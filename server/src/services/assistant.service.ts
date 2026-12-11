import { Types } from 'mongoose';
import { env } from '../config/env';
import { createError } from '../middleware/errorHandler';
import { Habit } from '../models/Habit';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { HabitService } from './habit.service';
import { ExpenseService } from './expense.service';
import { getFinancialSummary, toUTCDayEnd } from './financialAnalytics.service';
import { todayForTimezone } from './scheduling.service';
import { parse } from '../utils/validate';
import { createHabitSchema } from '../validators/habit.validators';
import type { AssistantTurn } from '../validators/assistant.validators';

/**
 * The voice assistant's "brain": an LLM (via OpenRouter) that turns a command
 * into calls to the app's own services. Every action goes through the same
 * services as the app, so ownership checks and validation apply unchanged.
 */

export interface AssistantAction {
  type: 'habit_logged' | 'habit_created' | 'expense_added';
  label: string;
}

export const NOT_UNDERSTOOD = "Sorry, I didn't catch that. Could you please repeat?";

type ToolCall = { id: string; function: { name: string; arguments: string } };
type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface Context {
  userId: string;
  today: Date; // UTC midnight of the user's local date
  habits: { _id: Types.ObjectId; name: string }[];
  categories: { _id: Types.ObjectId; name: string }[];
  actions: AssistantAction[];
}

const MAX_TOOL_ROUNDS = 4;

export class AssistantService {
  static enabled(): boolean {
    return Boolean(env.OPENROUTER_API_KEY);
  }

  static async run(userId: string, timezone: string, text: string, history: AssistantTurn[]) {
    const today = todayForTimezone(timezone);
    const [habits, categories] = await Promise.all([
      Habit.find({ userId, status: { $ne: 'archived' } }).select('name').lean(),
      ExpenseCategory.find({ userId, type: 'expense', status: { $ne: 'archived' } }).select('name').lean(),
    ]);
    const ctx: Context = { userId, today, habits, categories, actions: [] };

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt(today, timezone) },
      ...history.map((t) => ({ role: t.role, content: t.content }) as ChatMessage),
      { role: 'user', content: text },
    ];
    const tools = toolDefinitions(ctx);

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const reply = await chat(messages, tools);
      if (!reply.tool_calls?.length) {
        return { reply: reply.content?.trim() || NOT_UNDERSTOOD, actions: ctx.actions };
      }
      messages.push({ role: 'assistant', content: reply.content ?? null, tool_calls: reply.tool_calls });
      for (const call of reply.tool_calls) {
        const result = await runTool(call, ctx).catch((err: Error) => ({ error: err.message }));
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    return { reply: "Sorry, I couldn't finish that. Please try again.", actions: ctx.actions };
  }
}

// ─── Prompt ──────────────────────────────────────────────────────────────────

function systemPrompt(today: Date, timezone: string): string {
  const day = today.toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
  return `You are TickMark's voice assistant. TickMark tracks the user's habits and personal finances.
Today is ${day}, ${today.toISOString().slice(0, 10)} (timezone ${timezone}). Money is in Indian rupees (₹).

How to act:
- Use the tools to do what the user asks. Map everyday words to the closest existing category or habit (e.g. chai, lunch, groceries → Food; "workout" → the user's exercise habit).
- Dates: "today" is the default; understand "yesterday" and weekdays relative to today.
- Never say something was done unless a tool confirmed it.

How to reply (your reply is read aloud, so keep it short and plain — no markdown, lists or emojis):
1. Request understood and completed → start with "Done", then a few words saying what was done.
   Example: "Done. Added ₹200 under Food for today."
2. Request not understood (unclear, cut off, or unrelated to habits or money) → reply exactly:
   "${NOT_UNDERSTOOD}"
3. Request understood but a needed detail is missing or ambiguous (amount, which habit, which category) → ask ONE short question about only that part.
   Example: "How much did you spend on chai?"
4. A question (like "what's left today?" or "how much did I spend this week?") → answer it briefly; don't start with "Done".
5. If a tool returns an error, say briefly what went wrong.
Reply in the language the user spoke (English, Hindi or Hinglish), in at most two short sentences.`;
}

// ─── Tools ───────────────────────────────────────────────────────────────────

function toolDefinitions(ctx: Context) {
  // Offer the user's real habit and category names so the model picks valid ones.
  const habitName = ctx.habits.length
    ? { type: 'string', enum: ctx.habits.map((h) => h.name) }
    : { type: 'string', description: 'The user has no habits yet' };
  const categoryName = { type: 'string', enum: ctx.categories.map((c) => c.name) };
  const date = { type: 'string', description: 'YYYY-MM-DD; omit for today' };

  const fn = (name: string, description: string, properties: object, required: string[] = []) => ({
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, required } },
  });

  return [
    fn('log_habit', 'Record a habit as done, skipped or missed for a day.', {
      habit: habitName,
      status: { type: 'string', enum: ['completed', 'skipped', 'missed'] },
      value: { type: 'number', description: 'Amount done, for habits measured in minutes, pages, glasses etc.' },
      date,
    }, ['habit', 'status']),
    fn('create_habit', 'Create a new habit.', {
      name: { type: 'string' },
      frequency: { type: 'string', enum: ['daily', 'specific_days'] },
      days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'For specific_days: 0=Sun … 6=Sat' },
      type: { type: 'string', enum: ['binary', 'quantity', 'duration', 'count'], description: 'binary = done/not done' },
      target: { type: 'number' },
      unit: { type: 'string', description: 'e.g. minutes, pages, glasses' },
    }, ['name']),
    fn('list_today', "List today's scheduled habits and whether each is done.", {}),
    fn('add_expense', 'Record money the user spent.', {
      amount: { type: 'number', description: 'In rupees' },
      category: categoryName,
      description: { type: 'string', description: 'Short note, e.g. "chai"' },
      date,
    }, ['amount', 'category']),
    fn('spending_summary', 'Total income and spending for a period.', {
      period: { type: 'string', enum: ['today', 'this_week', 'this_month'] },
    }, ['period']),
  ];
}

async function runTool(call: ToolCall, ctx: Context): Promise<unknown> {
  const args = JSON.parse(call.function.arguments || '{}');
  const findByName = <T extends { name: string }>(list: T[], name: string) =>
    list.find((x) => x.name.toLowerCase() === String(name ?? '').toLowerCase());
  const dayOf = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00.000Z`) : ctx.today);

  switch (call.function.name) {
    case 'log_habit': {
      const habit = findByName(ctx.habits, args.habit);
      if (!habit) return { error: `No habit called "${args.habit}"` };
      const { completion } = await HabitService.logCompletion(ctx.userId, {
        habitId: habit._id.toString(),
        date: dayOf(args.date),
        status: args.status,
        value: typeof args.value === 'number' ? args.value : undefined,
      });
      ctx.actions.push({ type: 'habit_logged', label: `${habit.name}: ${args.status}` });
      return { ok: true, habit: habit.name, status: completion.status, date: completion.date.toISOString().slice(0, 10) };
    }

    case 'create_habit': {
      const data = parse(createHabitSchema, {
        name: args.name,
        type: args.type ?? 'binary',
        target: args.target,
        unit: args.unit,
        icon: '✅',
        schedule: { frequency: args.frequency ?? 'daily', days: args.frequency === 'specific_days' ? args.days : undefined },
      });
      const habit = await HabitService.create(ctx.userId, data);
      ctx.habits.push({ _id: habit._id as Types.ObjectId, name: habit.name });
      ctx.actions.push({ type: 'habit_created', label: `New habit: ${habit.name}` });
      return { ok: true, habit: habit.name };
    }

    case 'list_today': {
      const day = await HabitService.getDay(ctx.userId, ctx.today);
      return {
        habits: day.habits.map(({ habit, completion }) => ({ name: habit.name, status: completion?.status ?? 'not done yet' })),
      };
    }

    case 'add_expense': {
      const category = findByName(ctx.categories, args.category);
      if (!category) return { error: `No category called "${args.category}"` };
      if (!(Number(args.amount) > 0)) return { error: 'The amount must be more than zero' };
      const { budgetAlerts } = await ExpenseService.createExpense(new Types.ObjectId(ctx.userId), {
        amount: Number(args.amount),
        categoryId: category._id,
        date: dayOf(args.date),
        description: args.description || undefined,
      });
      ctx.actions.push({ type: 'expense_added', label: `₹${Number(args.amount)} · ${category.name}` });
      return { ok: true, amount: Number(args.amount), category: category.name, budgetAlerts };
    }

    case 'spending_summary': {
      const to = toUTCDayEnd(ctx.today);
      const from = new Date(ctx.today);
      if (args.period === 'this_week') from.setUTCDate(from.getUTCDate() - ((from.getUTCDay() + 6) % 7)); // Monday
      if (args.period === 'this_month') from.setUTCDate(1);
      const summary = await getFinancialSummary(new Types.ObjectId(ctx.userId), from, to);
      return { period: args.period, ...summary };
    }

    default:
      return { error: `Unknown tool ${call.function.name}` };
  }
}

// ─── LLM call ────────────────────────────────────────────────────────────────

async function chat(messages: ChatMessage[], tools: object[]) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'X-Title': 'TickMark',
    },
    body: JSON.stringify({ model: env.ASSISTANT_MODEL, messages, tools, temperature: 0.2, max_tokens: 300 }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    console.error(`⚠️  Assistant model call failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    throw createError('The assistant is unavailable right now. Please try again in a moment.', 502);
  }
  const data = (await res.json()) as { choices?: { message: { content: string | null; tool_calls?: ToolCall[] } }[] };
  const message = data.choices?.[0]?.message;
  if (!message) throw createError('The assistant is unavailable right now. Please try again in a moment.', 502);
  return message;
}
