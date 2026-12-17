from typing import Optional, List, Any, Dict, Union
from pydantic import BaseModel, Field


class AttachmentInput(BaseModel):
    id: str
    name: str
    size: int
    type: str
    data: Optional[str] = None  # base64 data URI or raw base64 string
    image_id: Optional[str] = None
    image_url: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    estimated_vision_tokens: Optional[int] = None
    extracted_text: Optional[str] = None


class ChatMessageInput(BaseModel):
    role: str = Field(
        ...,
        pattern="^(user|assistant|system|developer|tool)$",
        description="Role: user, assistant, system, developer, or tool",
    )
    content: Optional[Union[str, List[Dict[str, Any]]]] = ""
    attachments: Optional[List[AttachmentInput]] = None
    name: Optional[str] = None
    tool_call_id: Optional[str] = None
    tool_calls: Optional[List[Dict[str, Any]]] = None


class WebSourceSchema(BaseModel):
    index: int
    title: str
    url: str
    domain: str
    snippet: str


class ChatCompletionRequest(BaseModel):
    session_id: Optional[str] = None
    conversation_id: Optional[str] = None
    provider: Optional[str] = Field(default=None, description="ollama, llamacpp, koboldcpp, lmstudio, jan")
    model: str = Field(..., description="Target model tag or filename")
    messages: List[ChatMessageInput] = Field(..., min_length=1, description="List of messages (at least 1 required)")
    system_prompt: Optional[str] = None
    enable_thinking: bool = False
    think_level: Optional[str] = Field(default=None, pattern="^(fast|low|medium|high)$")
    reasoning_effort: Optional[str] = Field(default=None, pattern="^(none|minimal|low|medium|high)$")
    reasoning_budget: Optional[int] = None
    temperature: Optional[float] = 0.7
    top_p: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    repeat_penalty: Optional[float] = 1.1
    max_tokens: Optional[int] = 1024
    max_completion_tokens: Optional[int] = Field(default=None, ge=1)
    num_ctx: Optional[int] = Field(default=None, ge=512, le=262144)
    stop: Optional[Union[str, List[str]]] = None
    seed: Optional[int] = None
    response_format: Optional[Dict[str, Any]] = None
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[Union[str, Dict[str, Any]]] = None
    parallel_tool_calls: Optional[bool] = None
    web_search: bool = False
    use_knowledge_base: bool = False
    use_mcp_tools: bool = False
    attached_file_ids: Optional[List[str]] = None
    regenerate_from_existing: bool = False
    stream: bool = True
    stream_options: Optional[Dict[str, Any]] = None
    client_msg_id: Optional[str] = None


class MessageMetricsSchema(BaseModel):
    provider: str
    model: str
    prompt_tokens: int = 0
    thinking_tokens: int = 0
    completion_tokens: int = 0
    tokens_per_sec: float = 0.0
    ttft_ms: float = 0.0
    total_duration_ms: float = 0.0


class MessageResponse(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    thinking_content: Optional[str] = None
    reasoning: Optional[str] = None
    thinking_duration_ms: int = 0
    attachments: Optional[List[dict]] = None
    sources: Optional[List[dict]] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    metrics: Optional[MessageMetricsSchema] = None
    created_at: str


class SessionCreate(BaseModel):
    title: Optional[str] = "New Chat"
    provider: Optional[str] = "ollama"
    model: Optional[str] = "qwen3.5:4b"


class SessionUpdate(BaseModel):
    title: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None


class SessionResponse(BaseModel):
    id: str
    title: str
    provider: Optional[str]
    model: Optional[str]
    preview: Optional[str] = ""
    created_at: str
    updated_at: str
    messages_count: int = 0


class CompactSessionRequest(BaseModel):
    provider: Optional[str] = None
    model: Optional[str] = None
    keep_recent: int = Field(default=2, ge=0, le=6)


class CompactSessionResponse(BaseModel):
    session_id: str
    before_messages: int
    after_messages: int
    before_tokens: int
    after_tokens: int
    saved_tokens: int
    method: str  # "llm" | "extractive"
    summary: str
    messages: List[MessageResponse]

