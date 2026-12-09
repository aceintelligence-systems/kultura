"use client";

import { useEffect, useState } from "react";
import { PixelMBare } from "./brand-logo";
import { PromptComposer } from "./prompt-composer";
import type { FileAttachment, ChatInferenceSettings, Message } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";

interface WelcomeScreenProps {
  onSend: (content: string) => void;
  onStop?: () => void;
  onAddFile: (file: File) => void;
  onRemoveFile: (id: string) => void;
  attachments: FileAttachment[];
  disabled?: boolean;
  isGenerating?: boolean;
  isModelReady?: boolean;
  selectedProvider?: string;
  selectedModel?: string;
  providerModels?: ModelInfo[];
  messages?: Message[];
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (newSettings: Partial<ChatInferenceSettings>) => void;
}

interface GreetingData {
  title: string;
  subtitle: string;
}

function getTimeBasedGreeting(): GreetingData {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) {
    return {
      title: "Good morning.",
      subtitle: "What are we building together today?",
    };
  } else if (hour >= 12 && hour < 17) {
    return {
      title: "Welcome back.",
      subtitle: "How can I help move your work forward this afternoon?",
    };
  } else if (hour >= 17 && hour < 22) {
    return {
      title: "Good evening.",
      subtitle: "Winding down, or getting into deep focus?",
    };
  } else {
    return {
      title: "Late-night session.",
      subtitle: "Private local inference is ready whenever inspiration strikes.",
    };
  }
}

export function WelcomeScreen({
  onSend,
  onStop,
  onAddFile,
  onRemoveFile,
  attachments,
  disabled,
  isGenerating,
  isModelReady = true,
  selectedProvider,
  selectedModel,
  providerModels,
  messages,
  settings,
  onUpdateSettings,
}: WelcomeScreenProps) {
  const [greeting, setGreeting] = useState<GreetingData>({
    title: "Welcome back.",
    subtitle: "What would you like to build today?",
  });

  useEffect(() => {
    setGreeting(getTimeBasedGreeting());
  }, []);

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-2xl flex flex-col items-start gap-6">
        <PixelMBare width={40} />
        <div className="flex flex-col gap-2">
          <span className="editorial-eyebrow">Kultura Workspace · Local Inference</span>
          <h1
            className="editorial-display text-4xl sm:text-5xl"
            suppressHydrationWarning
          >
            {greeting.title}
          </h1>
          <p className="editorial-lead text-[1.0625rem]" suppressHydrationWarning>
            {greeting.subtitle}
          </p>
        </div>
        <div className="w-full">
          <PromptComposer
            onSend={onSend}
            onStop={onStop}
            onAddFile={onAddFile}
            onRemoveFile={onRemoveFile}
            attachments={attachments}
            disabled={disabled}
            isGenerating={isGenerating}
            isModelReady={isModelReady}
            selectedProvider={selectedProvider}
            selectedModel={selectedModel}
            providerModels={providerModels}
            messages={messages}
            settings={settings}
            onUpdateSettings={onUpdateSettings}
          />
        </div>
      </div>
    </div>
  );
}
