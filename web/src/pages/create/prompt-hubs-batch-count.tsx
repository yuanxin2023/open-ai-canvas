import { ImageParameterInput } from "@/components/image-parameter-fields";
import { PROMPT_HUBS_BATCH_PROTOCOL, creationImageBatchCount, promptHubsBatchChoices } from "./prompt-hubs-image-batch";

export function PromptHubsBatchCount({ protocol, count, activeTaskLimit, onChange }: { protocol?: string; count: string; activeTaskLimit: number; onChange: (count: string) => void }) {
    if (protocol !== PROMPT_HUBS_BATCH_PROTOCOL) return null;
    const choices = promptHubsBatchChoices(activeTaskLimit);
    const value = creationImageBatchCount(protocol, count, 1, activeTaskLimit);
    return (
        <div className="space-y-2" role="group" aria-label="本次生成数量">
            <div className="text-sm font-medium">本次生成数量</div>
            <ImageParameterInput
                field={{ name: "batchCount", label: "本次生成数量", type: "integer", values: choices, min: 1, max: choices.at(-1), default: 1 }}
                value={value}
                inlineChoices
                onChange={(next) => onChange(String(next ?? 1))}
            />
            <p className="text-xs text-muted-foreground">每张独立生成、独立计费；数量受账号同时任务数限制。</p>
        </div>
    );
}
