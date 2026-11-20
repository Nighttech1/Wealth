import { useCallback, useRef, useState } from "react";
import type { GoalHistoryRow } from "../../data/mockFinancialGoals";
import type { PortfolioValueRow } from "../../types/assetPortfolio";
import { useSettings } from "../../context/SettingsContext";
import { askAssetAi } from "../../services/aiAssistant";
import { AiChatPanel } from "../ui/AiChatPanel";

interface AssetAiAssistantProps {
  assetName: string;
  valueRows: PortfolioValueRow[];
  profitRows: GoalHistoryRow[];
  onValueRowsChange: (rows: PortfolioValueRow[]) => void;
  onProfitRowsChange: (rows: GoalHistoryRow[]) => void;
}

export function AssetAiAssistant({
  assetName,
  valueRows,
  profitRows,
  onValueRowsChange,
  onProfitRowsChange,
}: AssetAiAssistantProps) {
  const { aiApiKey, aiApiBaseUrl, aiUpstreamUrl, aiModel, aiTablePrompt } = useSettings();
  const undoSnapshot = useRef<{
    valueRows: PortfolioValueRow[];
    profitRows: GoalHistoryRow[];
  } | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const handleSend = useCallback(
    async (messages: Parameters<typeof askAssetAi>[0]["messages"], fileTexts: string[]) => {
      undoSnapshot.current = {
        valueRows: valueRows.map((r) => ({ ...r })),
        profitRows: profitRows.map((r) => ({ ...r })),
      };
      setCanUndo(true);
      const result = await askAssetAi({
        apiKey: aiApiKey,
        apiBaseUrl: aiApiBaseUrl,
        model: aiModel,
        assetName,
        messages,
        valueRows,
        profitRows,
        fileTexts,
        tablePromptBase: aiTablePrompt,
        upstreamUrl: aiUpstreamUrl,
      });
      let applied = false;
      if (result.update?.valueRows) {
        onValueRowsChange(result.update.valueRows);
        applied = true;
      }
      if (result.update?.profitRows) {
        onProfitRowsChange(result.update.profitRows);
        applied = true;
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
      aiUpstreamUrl,
      aiModel,
      aiTablePrompt,
      assetName,
      valueRows,
      profitRows,
      onValueRowsChange,
      onProfitRowsChange,
    ],
  );

  return (
    <AiChatPanel
      title="ИИ-помощник"
      placeholder="Опишите данные по активу, прикрепите файл или надиктуйте голосом — я заполню таблицы «Стоимость» и «Прибыль»."
      onSend={handleSend}
      onUndo={() => {
        if (undoSnapshot.current) {
          onValueRowsChange(undoSnapshot.current.valueRows);
          onProfitRowsChange(undoSnapshot.current.profitRows);
          undoSnapshot.current = null;
          setCanUndo(false);
        }
      }}
      canUndo={canUndo}
    />
  );
}
