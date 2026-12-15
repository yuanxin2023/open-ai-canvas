export const PROMPT_HUBS_BATCH_PROTOCOL = "prompt-hubs-gpt-image-native-batch";

export function promptHubsBatchChoices(activeTaskLimit: number): number[] {
    const limit = Number.isFinite(activeTaskLimit) ? Math.max(1, Math.floor(activeTaskLimit)) : 1;
    return [1, 2, 4].filter((count) => count <= limit);
}

export function creationImageBatchCount(protocol: string | undefined, requested: string | number, legacyLimit: number, activeTaskLimit: number): number {
    const numeric = Number(requested);
    const count = Number.isFinite(numeric) ? Math.max(1, Math.floor(numeric)) : 1;
    if (protocol !== PROMPT_HUBS_BATCH_PROTOCOL) return Math.max(1, Math.min(legacyLimit, count));
    return (
        promptHubsBatchChoices(activeTaskLimit)
            .filter((choice) => choice <= count)
            .at(-1) || 1
    );
}

// 批次张数只用于前端拆单；不能进入单任务的准入、报价或插件 count 绑定。
export function creationImageTaskConfig<T extends { count?: string; imageParameters?: string }>(config: T, protocol: string | undefined): T {
    if (protocol !== PROMPT_HUBS_BATCH_PROTOCOL) return config;
    const values: unknown = JSON.parse(config.imageParameters || "{}");
    if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("图片参数必须为 JSON 对象");
    const parameters = { ...values } as Record<string, unknown>;
    delete parameters.count;
    return { ...config, count: "1", imageParameters: JSON.stringify(parameters) };
}
