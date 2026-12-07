export interface SystemPromptPreset {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  temperature: number;
  repeatPenalty: number;
  maxTokens: number;
  enableThinking: boolean;
  reasoningBudget?: number | null;
}

export const SYSTEM_PROMPT_PRESETS: SystemPromptPreset[] = [
  {
    id: "default",
    name: "Standard",
    description: "Balanced, helpful, and direct assistance",
    systemPrompt: "You are Kultura, an expert local AI assistant. Be helpful, direct, and concise.",
    temperature: 0.7,
    repeatPenalty: 1.1,
    maxTokens: 2048,
    enableThinking: false,
    reasoningBudget: 0,
  },
  {
    id: "concise",
    name: "Ultra Fast",
    description: "Direct answers without conversational filler",
    systemPrompt: "Answer directly and concisely without conversational pleasantries. Provide the answer immediately.",
    temperature: 0.3,
    repeatPenalty: 1.15,
    maxTokens: 1024,
    enableThinking: false,
    reasoningBudget: 0,
  },
  {
    id: "engineer",
    name: "Senior Dev",
    description: "Production-ready, strictly typed code and architecture",
    systemPrompt:
      "You are an expert principal software engineer. Provide robust, typed, production-ready solutions with clean architecture and error handling.",
    temperature: 0.4,
    repeatPenalty: 1.1,
    maxTokens: 4096,
    enableThinking: false,
    reasoningBudget: 0,
  },
  {
    id: "reasoner",
    name: "Deep Thinker",
    description: "Extended Thinking with grounded deduction and anti-hallucination architecture",
    systemPrompt:
      "Analyze problems with high epistemic rigor. Ground deductions strictly in verified facts, maintain forward momentum without circular self-doubt, and synthesize a clear, substantiated answer.",
    temperature: 0.6,
    repeatPenalty: 1.1,
    maxTokens: 4096,
    enableThinking: true,
    reasoningBudget: null,
  },
  {
    id: "creative",
    name: "Creative",
    description: "Expressive and evocative writing",
    systemPrompt: "You are an imaginative and expressive creative writer. Craft engaging, stylistically rich prose.",
    temperature: 0.9,
    repeatPenalty: 1.05,
    maxTokens: 4096,
    enableThinking: false,
    reasoningBudget: 0,
  },
];
