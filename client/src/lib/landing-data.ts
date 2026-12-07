export const DEPLOY_COMMANDS = {
  compose: `git clone https://github.com/aceintelligence-systems/kultura.git
cd kultura && cp .env.example .env
docker compose --profile all up -d`,
  standalone: `docker run -d --name kultura --gpus all \\
  -p 3000:3000 -p 8000:8000 -v kultura_models:/models \\
  omchoksi/kultura:latest`,
} as const;

export interface ApiCapabilityItem {
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  python: string;
  javascript: string;
  curl: string;
}

export const API_CAPABILITIES: ApiCapabilityItem[] = [
  {
    id: "chat",
    title: "Chat Completions",
    subtitle: "OpenAI-compatible /v1 streaming across Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan",
    accentColor: "#4F5CD9",
    python: `from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:8000/v1",
    api_key="kult_YOUR_KEY",
)
resp = client.chat.completions.create(
    model="qwen3.5:4b",
    messages=[{"role": "user", "content": "Explain mutual-exclusion VRAM locking"}],
    stream=True,
)`,
    javascript: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:8000/v1",
  apiKey: "kult_YOUR_KEY",
});

const stream = await client.chat.completions.create({
  model: "qwen3.5:4b",
  messages: [{ role: "user", content: "Explain mutual-exclusion VRAM locking" }],
  stream: true,
});`,
    curl: `curl -X POST http://localhost:8000/v1/chat/completions \\
  -H "Authorization: Bearer kult_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"qwen3.5:4b","messages":[{"role":"user","content":"Hello"}]}'`,
  },
  {
    id: "tts",
    title: "Text to Speech",
    subtitle: "Local Kokoro TTS :8880 voice synthesis returning MP3 audio streams",
    accentColor: "#C85A32",
    python: `import httpx

resp = httpx.post(
    "http://localhost:8000/v1/audio/speech",
    headers={"Authorization": "Bearer kult_YOUR_KEY"},
    json={"model": "kokoro", "voice": "af_heart", "response_format": "mp3", "input": "Welcome to Kultura."},
)
open("speech.mp3", "wb").write(resp.content)`,
    javascript: `const res = await fetch("http://localhost:8000/v1/audio/speech", {
  method: "POST",
  headers: {
    "Authorization": "Bearer kult_YOUR_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ model: "kokoro", voice: "af_heart", response_format: "mp3", input: "Welcome to Kultura." }),
});`,
    curl: `curl -X POST http://localhost:8000/v1/audio/speech \\
  -H "Authorization: Bearer kult_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"kokoro","voice":"af_heart","input":"Local speech ready"}' --output out.mp3`,
  },
  {
    id: "stt",
    title: "Speech to Text",
    subtitle: "OpenAI-compatible transcription backed by local faster-whisper :9000",
    accentColor: "#059669",
    python: `import httpx

with open("meeting.webm", "rb") as audio:
    r = httpx.post(
        "http://localhost:8000/v1/audio/transcriptions",
        headers={"Authorization": "Bearer kult_YOUR_KEY"},
        data={"model": "whisper-1"},
        files={"file": audio},
    )
print(r.json()["text"])`,
    javascript: `const form = new FormData();
form.append("model", "whisper-1");
form.append("file", audioBlob, "voice.webm");

const res = await fetch("http://localhost:8000/v1/audio/transcriptions", {
  method: "POST",
  headers: { "Authorization": "Bearer kult_YOUR_KEY" },
  body: form,
});`,
    curl: `curl -X POST http://localhost:8000/v1/audio/transcriptions \\
  -H "Authorization: Bearer kult_YOUR_KEY" \\
  -F "model=whisper-1" -F "file=@voice.webm"`,
  },
  {
    id: "rag",
    title: "Parse & Private RAG",
    subtitle: "Docling parsing + ONNX embeddings stored per user in PostgreSQL pgvector",
    accentColor: "#D97706",
    python: `import httpx

res = httpx.post(
    "http://localhost:8000/api/rag/query",
    headers={"Authorization": "Bearer kult_YOUR_KEY"},
    json={"query": "Zero-Waste VRAM manager and idle unload", "top_k": 4},
)
for match in res.json()["matches"]:
    print(match["filename"], match["score"])`,
    javascript: `const res = await fetch("http://localhost:8000/api/rag/query", {
  method: "POST",
  headers: {
    "Authorization": "Bearer kult_YOUR_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ query: "Zero-Waste VRAM manager", top_k: 4 }),
});`,
    curl: `curl -X POST http://localhost:8000/api/rag/query \\
  -H "Authorization: Bearer kult_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"query":"Zero-Waste VRAM manager","top_k":4}'`,
  },
];
