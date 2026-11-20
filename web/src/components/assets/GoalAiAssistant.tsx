import { useCallback, useRef, useState } from "react";
import type { GoalHistoryRow } from "../../data/mockFinancialGoals";
import { useSettings } from "../../context/SettingsContext";
import { askGoalAi } from "../../services/aiAssistant";
import { AiChatPanel } from "../ui/AiChatPanel";

interface GoalAiAssistantProps {
  goalTitle: string;
  target: number;
  rows: GoalHistoryRow[];
  onRowsChange: (rows: GoalHistoryRow[]) => void;
  onTargetChange?: (target: number) => void;
  onTitleChange?: (title: string) => void;
  onDescriptionChange?: (description: string) => void;
}

export function GoalAiAssistant({
  goalTitle,
  target,
  rows,
  onRowsChange,
  onTargetChange,
  onTitleChange,
  onDescriptionChange,
}: GoalAiAssistantProps) {
  const { aiApiKey, aiApiBaseUrl, aiModel, aiTablePrompt } = useSettings();
  const undoSnapshot = useRef<GoalHistoryRow[] | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const handleSend = useCallback(
    async (messages: Parameters<typeof askGoalAi>[0]["messages"], fileTexts: string[]) => {
      undoSnapshot.current = rows.map((r) => ({ ...r }));
      setCanUndo(true);
      const result = await askGoalAi({
        apiKey: aiApiKey,
        apiBaseUrl: aiApiBaseUrl,
        model: aiModel,
        goalTitle,
        messages,
        rows,
        target,
        fileTexts,
        tablePromptBase: aiTablePrompt,
      });
      let applied = false;
      if (result.update?.rows) {
        onRowsChange(result.update.rows);
        applied = true;
      }
      if (result.update?.target !== undefined && onTargetChange) {
        onTargetChange(result.update.target);
        applied = true;
      }
      if (result.update?.title && onTitleChange) onTitleChange(result.update.title);
      if (result.update?.description && onDescriptionChange) {
        onDescriptionChange(result.update.description);
      }
      if (!applied) {
        undoSnapshot.current = null;
        setCanUndo(false);
      }
      return result.reply;
    },
    [
      aiApiKey,
      aiApiBaseUrl,
      aiModel,
      aiTablePrompt,
      goalTitle,
      rows,
      target,
      onRowsChange,
      onTargetChange,
      onTitleChange,
      onDescriptionChange,
    ],
  );

  return (
    <AiChatPanel
      title="ИИ-помощник для цели"
      placeholder="Опишите накопления по цели или прикрепите файл — я заполню план и факт в таблице."
      onSend={handleSend}
      onUndo={() => {
        if (undoSnapshot.current) {
          onRowsChange(undoSnapshot.current);
          undoSnapshot.current = null;
          setCanUndo(false);
        }
      }}
      canUndo={canUndo}
    />
  );
}
