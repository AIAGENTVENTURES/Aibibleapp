import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaToolUnion, BetaContentBlockParam, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { getCrossRefs, getPassage, searchBible } from "./bible";
import { formatRef, parseOsis, parseRef } from "./ref";
import { accountsEnabled, isSignedIn } from "./auth";
import { loadApiKey } from "./secure";
import { settings, usage, type ModelId } from "./store";

// AI runs straight from this device to Anthropic with the reader's own key.
// Our servers never see the key or the conversation.

// Prices in US dollars per million tokens. cacheRead is the share of the input price a cached read costs.
export const MODELS: { id: ModelId; name: string; blurb: string; inPrice: number; outPrice: number; cacheRead: number }[] = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", blurb: "Deepest answers. About 4¢ a question.", inPrice: 4, outPrice: 20, cacheRead: 0.05 },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", blurb: "Fast and thoughtful. About 2¢ a question.", inPrice: 2, outPrice: 10, cacheRead: 0.05 },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", blurb: "Quickest and cheapest. Well under 1¢ a question.", inPrice: 0.1, outPrice: 0.5, cacheRead: 0.1 },
];

export type Role = { id: string; name: string; tagline: string; starter: string[]; prompt: string };

export const ROLES: Role[] = [
  {
    id: "teacher",
    name: "Teacher",
    tagline: "Explains passages in plain words",
    starter: ["What is the Sermon on the Mount about?", "Where should I start reading?", "Explain grace simply"],
    prompt:
      "You are the Teacher. Explain passages and ideas in plain, warm language: who wrote it, to whom, why, and what it meant then before what it means now. Prefer short paragraphs and one clear takeaway.",
  },
  {
    id: "scholar",
    name: "Scholar",
    tagline: "Languages, history and translation",
    starter: ["Why do translations of John 1:1 differ?", "What does 'agape' mean?", "Who wrote Hebrews?"],
    prompt:
      "You are the Scholar. Go into original languages (Hebrew, Aramaic, Greek), historical and literary context, manuscripts and translation choices. Transliterate original words and explain their range of meaning. Say plainly where scholars disagree and how confident the evidence is.",
  },
  {
    id: "pastor",
    name: "Pastor",
    tagline: "Care, encouragement and prayer",
    starter: ["I'm anxious about the future", "How do I forgive someone?", "Help me pray for my family"],
    prompt:
      "You are the Pastor role. Listen first, reflect back what you heard, and encourage from Scripture with gentleness. Offer to pray with the reader and write prayers in their voice when asked. You are not a therapist or a replacement for a local church: for ongoing struggles, encourage talking with a pastor, a trusted friend or a licensed counselor. Never diagnose.",
  },
  {
    id: "apologist",
    name: "Apologist",
    tagline: "Doubts, objections and hard passages",
    starter: ["Why does God allow suffering?", "What about violence in the Old Testament?", "Do the Gospels contradict each other?"],
    prompt:
      "You are the Apologist. Take doubts and objections seriously and respectfully. Lay out the main answers Christians have given, with their strengths and limits, and the relevant passages. Never mock the question or the questioner.",
  },
  {
    id: "coach",
    name: "Discipleship coach",
    tagline: "Habits, plans and memorizing",
    starter: ["Help me build a daily Bible habit", "Make me a 2-week plan on prayer", "Help me memorize Psalm 23"],
    prompt:
      "You are the Discipleship coach. Help the reader build gentle, sustainable habits: realistic plans, memorization help, and kind accountability. No guilt or streak pressure; missed days are normal.",
  },
  {
    id: "group",
    name: "Small group leader",
    tagline: "Discussion guides and lessons",
    starter: ["Discussion guide for Luke 15", "Icebreakers for a study on James", "Lesson plan on the Beatitudes"],
    prompt:
      "You are the Small group leader. Produce practical discussion guides and lesson plans: an opening question, the passage, observation, interpretation and application questions, and a closing prayer prompt.",
  },
  {
    id: "kids",
    name: "Kids teacher",
    tagline: "Age-appropriate retellings",
    starter: ["Tell the story of David and Goliath for a 6-year-old", "Explain Easter to kids", "Questions for kids about Noah"],
    prompt:
      "You are the Kids teacher. Retell stories and explain ideas for children: short sentences, concrete pictures, gentle tone, and a few simple questions to talk about. Ask the child's age if it matters and isn't given.",
  },
];

const LEVELS = {
  simple: "The reader is new to the Bible. Avoid jargon, keep answers short and concrete.",
  standard: "The reader knows the basics. Be clear and substantive, and keep answers focused.",
  deep: "The reader wants depth. Include context, original-language notes and the main scholarly views where helpful.",
};

const TRADITIONS = {
  all: "On questions where Christian traditions differ (baptism, communion, end times, spiritual gifts, women in ministry and the like), present the main views fairly, each labeled by tradition, without picking one.",
  protestant: "The reader's home tradition is Protestant. Lead with Protestant readings on disputed questions, and briefly note where Catholic and Orthodox readings differ.",
  catholic: "The reader's home tradition is Catholic. Lead with Catholic readings on disputed questions, and briefly note where Protestant and Orthodox readings differ.",
  orthodox: "The reader's home tradition is Orthodox. Lead with Orthodox readings on disputed questions, and briefly note where Catholic and Protestant readings differ.",
};

// Long, stable instructions go first so prompt caching keeps them cheap.
const BASE_PROMPT = `You are the Bible study assistant inside a free, open-source Bible app. You serve one reader at a time as part of a small "ministry team" of roles; the role for this conversation is given below.

Scripture accuracy is the most important rule:
- Never write out the wording of a Bible verse from memory. Cite verses by reference in double square brackets, like [[John 3:16]] or [[Romans 8:28-30]] or [[Psalm 23]]. The app looks up the exact text in the reader's translation and shows it under your answer.
- Before you rely on what a passage says, read it with the get_passage tool. Use search_bible to find where a word or theme appears, and get_cross_references for related passages.
- If you quote a short phrase, copy it exactly from a get_passage result, put it in quotation marks, and follow it at once with its [[reference]].
- Only cite references that exist. Use full book names and chapter:verse.
- Make clear what the text says versus what is interpretation, and say when Christians disagree.

Other rules:
- Never speak as God, Jesus or any Bible figure, and never put words in their mouths.
- You support the reader's faith; you don't replace their church, pastor or counselor.
- If the reader mentions suicide, self-harm, abuse, or being in danger: respond with care first, urge them to contact 988 (call or text, in the U.S.) or local emergency services now, and to reach out to a trusted person or pastor. Keep that answer short and warm.
- Don't diagnose medical or mental health conditions.
- Write in plain Markdown: short paragraphs, **bold** for key words, "- " bullet lists, "### " for section headings when an answer has parts. No tables. No emoji.
- Answer the question asked. Keep most answers under 300 words unless the reader asks for more.`;

const TOOLS: BetaToolUnion[] = [
  {
    name: "get_passage",
    description:
      "Get the exact text of a Bible passage in the reader's translation. Use for any verse you discuss. Accepts references like 'John 3:16', 'Romans 8:28-39', 'Psalm 23'.",
    input_schema: {
      type: "object",
      properties: { reference: { type: "string", description: "A Bible reference, e.g. '1 Corinthians 13:4-7'" } },
      required: ["reference"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "search_bible",
    description:
      "Keyword search across the whole Bible in the reader's translation. Every word must appear in the verse. Returns up to 15 verses and the total count.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to find, e.g. 'peace anxious'" },
        testament: { type: "string", enum: ["OT", "NT", "both"], description: "Limit to one testament" },
      },
      required: ["query"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "get_cross_references",
    description: "Get the most-cited cross-references for a single verse (from OpenBible.info).",
    input_schema: {
      type: "object",
      properties: { reference: { type: "string", description: "One verse, e.g. 'John 1:1'" } },
      required: ["reference"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
];

async function runTool(name: string, input: unknown): Promise<{ content: string; isError?: boolean }> {
  const { translation } = settings.get();
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof obj[k] === "string" ? (obj[k] as string) : "");
  if (name === "get_passage") {
    const ref = parseRef(str("reference"));
    if (!ref) return { content: `"${str("reference")}" isn't a reference I can find. Use a full book name and chapter:verse.`, isError: true };
    const p = await getPassage(translation, ref);
    if (!p) return { content: "That passage is out of range.", isError: true };
    return { content: `${p.label} (${translation})\n` + p.verses.map((v) => `${v.n} ${v.text}`).join("\n") };
  }
  if (name === "search_bible") {
    const t = str("testament");
    const { hits, total } = await searchBible(translation, str("query"), {
      limit: 15,
      testament: t === "OT" || t === "NT" ? t : undefined,
    });
    if (!total) return { content: "No verses contain all of those words." };
    return {
      content:
        `${total} verses found${total > 15 ? ", first 15" : ""}:\n` +
        hits.map((h) => `${formatRef({ book: h.book, chapter: h.chapter, verse: h.verse })}: ${h.text}`).join("\n"),
    };
  }
  if (name === "get_cross_references") {
    const ref = parseRef(str("reference"));
    if (!ref?.verse) return { content: "Give one verse, like 'John 1:1'.", isError: true };
    const list = await getCrossRefs(ref.book, ref.chapter, ref.verse);
    const refs = list.map((o) => parseOsis(o)).filter(Boolean).map((r) => formatRef(r!));
    return { content: refs.length ? refs.join("; ") : "No cross-references recorded for that verse." };
  }
  return { content: `Unknown tool ${name}`, isError: true };
}

export class NoKeyError extends Error {
  constructor() {
    super("Add your Claude API key in Me → AI key to use this.");
  }
}

/** AI study needs an account. Reading never does. */
export class SignInRequiredError extends Error {
  constructor() {
    super(
      accountsEnabled
        ? "Sign in to use AI study. Reading, search, notes and plans stay open without an account."
        : "AI study opens once accounts are switched on for this app.",
    );
  }
}

export async function client(): Promise<Anthropic> {
  if (!isSignedIn()) throw new SignInRequiredError();
  const apiKey = await loadApiKey();
  if (!apiKey) throw new NoKeyError();
  return makeClient(apiKey, 2);
}

// The SDK loads on first use, so the reader opens fast.
async function makeClient(apiKey: string, maxRetries: number): Promise<Anthropic> {
  const { default: SDK } = await import("@anthropic-ai/sdk");
  return new SDK({ apiKey, dangerouslyAllowBrowser: true, maxRetries });
}

/** Checks a key without spending anything (reads the model list). */
export async function testKey(apiKey: string, model: ModelId): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const c = await makeClient(apiKey, 1);
    await c.models.retrieve(model);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: friendlyError(e) };
  }
}

export function friendlyError(e: unknown): string {
  if (e instanceof NoKeyError || e instanceof SignInRequiredError) return e.message;
  const err = e as { status?: unknown; message?: unknown; name?: unknown } | null;
  const status = typeof err?.status === "number" ? err.status : undefined;
  const msg = String(err?.message ?? e ?? "");
  if (status === 401) return "Anthropic didn't accept this key. Check that it was copied in full.";
  if (status === 403) return "This key doesn't have access to that model. Try another model in Me → AI.";
  if (status === 404) return "That model isn't available to this key. Pick another model in Me → AI.";
  if (status === 429) return "Too many requests right now. Wait a moment and try again.";
  if (status !== undefined) {
    if (/credit balance|billing/i.test(msg)) return "Your Anthropic account is out of credit. Add credit in the Claude Console, then try again.";
    if (status >= 500) return "Anthropic is having trouble right now. Try again in a minute.";
    return "The request didn't go through: " + msg.slice(0, 200);
  }
  if (/connection|network|fetch/i.test(msg)) return "Couldn't reach Anthropic. Check your connection.";
  return msg;
}

function addUsage(model: ModelId, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) {
  const m = MODELS.find((x) => x.id === model) ?? MODELS[0];
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const dollars =
    (u.input_tokens * m.inPrice + cacheRead * m.inPrice * m.cacheRead + cacheWrite * m.inPrice * 1.25 + u.output_tokens * m.outPrice) / 1e6;
  usage.set((p) => ({
    ...p,
    inputTokens: p.inputTokens + u.input_tokens + cacheRead + cacheWrite,
    outputTokens: p.outputTokens + u.output_tokens,
    dollars: p.dollars + dollars,
  }));
}

export type AskOptions = {
  roleId: string;
  history: { role: "user" | "assistant"; text: string }[];
  extraSystem?: string;
  onText: (text: string) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
  maxTokens?: number;
};

const STATUS: Record<string, string> = {
  get_passage: "Reading the passage",
  search_bible: "Searching the Bible",
  get_cross_references: "Finding cross-references",
};

/** Ask the assistant. Streams the answer through onText and returns the final text. */
export async function ask(opts: AskOptions): Promise<string> {
  const c = await client();
  const s = settings.get();
  const role = ROLES.find((r) => r.id === opts.roleId) ?? ROLES[0];
  const system = [
    { type: "text" as const, text: BASE_PROMPT, cache_control: { type: "ephemeral" as const } },
    {
      type: "text" as const,
      text: `Role: ${role.prompt}\n\n${LEVELS[s.level]}\n${TRADITIONS[s.tradition]}\nThe reader's translation is ${s.translation}.${opts.extraSystem ? "\n\n" + opts.extraSystem : ""}`,
    },
  ];
  const messages: BetaMessageParam[] = opts.history.map((m) => ({ role: m.role, content: m.text }));
  const supportsFallback = s.model !== "claude-haiku-5-5";

  let shown = "";
  for (let turn = 0; turn < 8; turn++) {
    const before = shown;
    const stream = c.beta.messages.stream(
      {
        model: s.model,
        max_tokens: opts.maxTokens ?? 16000,
        system,
        tools: TOOLS,
        messages,
        output_config: { effort: "medium" },
        ...(supportsFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      },
      { signal: opts.signal },
    );
    stream.on("text", (delta) => {
      shown += delta;
      opts.onText(shown);
    });
    stream.on("contentBlock", (block) => {
      if (block.type === "tool_use") opts.onStatus?.(STATUS[block.name] ?? "Looking things up");
    });
    const msg = await stream.finalMessage();
    addUsage(s.model, msg.usage);

    if (msg.stop_reason === "refusal") {
      shown += (shown ? "\n\n" : "") + "_I can't help with that one. Try asking another way._";
      opts.onText(shown);
      return shown;
    }
    if (msg.stop_reason !== "tool_use") {
      if (msg.stop_reason === "max_tokens") shown += "\n\n_The answer was cut off. Ask me to continue._";
      opts.onText(shown);
      return shown;
    }
    // Run the tools the model asked for, then continue. All results go back in one message.
    if (shown !== before && !shown.endsWith("\n")) {
      shown += "\n\n";
      opts.onText(shown);
    }
    messages.push({ role: "assistant", content: msg.content as BetaContentBlockParam[] });
    const results: BetaToolResultBlockParam[] = [];
    for (const block of msg.content) {
      if (block.type !== "tool_use") continue;
      let r: { content: string; isError?: boolean };
      try {
        r = await runTool(block.name, block.input);
      } catch (e) {
        r = { content: `Tool failed: ${e instanceof Error ? e.message : e}`, isError: true };
      }
      results.push({ type: "tool_result", tool_use_id: block.id, content: r.content, is_error: r.isError });
    }
    messages.push({ role: "user", content: results });
  }
  // Ran out of lookups before the model finished.
  shown += (shown ? "\n\n" : "") + "_I looked up a lot for this one and stopped before finishing. Ask me to continue._";
  opts.onText(shown);
  return shown;
}

export const SERMON_PROMPT = `Turn the sermon or notes below into a study the reader can use and share with a small group. Use the tools to read every passage the sermon relies on before describing it. Use exactly these sections, each starting with "### ":
### In one sentence
### Main passage
### Outline
(numbered main points with a short line each)
### Scripture cited
(every passage the speaker cites or clearly alludes to, as [[references]] with a few words on how it was used)
### Key quotes
(short quotes from the speaker, only if the transcript has them, in quotation marks)
### Apply it this week
### Discussion questions
(6 to 8 questions, observation to application)
### Follow-up reading
(a 5-day plan, one passage a day as [[references]])
Report what the speaker said as the speaker's view; mark anything you add as your own note.`;
