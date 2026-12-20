import { describe, expect, test } from "bun:test";
import { CONTENT_MODERATION_MESSAGE, generationErrorMessage, generationFailureMetadata } from "../src/lib/generation-error";
import { STORAGE_LIMIT_REASONS } from "../src/lib/workspace-storage";
import { ApiError } from "../src/services/api/request";

test("generation preserves the resource limit without suggesting a credit purchase", () => {
    const message = "每个账号 UTC 自然日上传额度不足以容纳一个最大生成文件（64MB）";
    const error = new ApiError(message, { status: 403, code: 40301, reason: "quota_exceeded" });
    expect(generationErrorMessage(error)).toBe(message);
    expect(generationFailureMetadata(error, "test")).toEqual({ errorDetails: message });
    expect(generationErrorMessage({ reason: "quota_exceeded" })).toContain("资源配额");
    expect(generationErrorMessage({ reason: "quota_exceeded", msg: "账号素材数量已达到 100 个上限；上游：https://private.test" })).toBe("账号素材数量已达到 100 个上限");
});

test("only an actual credit shortfall retains image purchase guidance", () => {
    const error = new ApiError("积分不足，请充值后重试", { status: 400, code: 40001, reason: "insufficient_credits" });
    expect(generationErrorMessage(error)).toBe(error.message);
    expect(generationFailureMetadata(error, "test")).toEqual({ errorDetails: error.message, generationErrorReason: "insufficient_credits" });
});

test("Agent history quota explains recovery without offering file storage", () => {
    const reason = "agent_history_capacity_exceeded";
    expect(generationErrorMessage({ reason })).toContain("管理员");
    expect(generationErrorMessage({ reason })).not.toMatch(/充值|购买|素材/);
    expect(STORAGE_LIMIT_REASONS.has(reason)).toBe(false);
    expect(STORAGE_LIMIT_REASONS.has("storage_capacity_exceeded")).toBe(true);
});

describe("safe upstream error details", () => {
    const detail = "非常抱歉，生成的图片可能违反了关于裸露、色情或情色内容的防护限制。请重试或修改提示语。";
    test("drops upstream detail from the card", () => {
        const message = `模型服务拒绝了请求，请检查模型和参数；上游：${detail}`;
        expect(generationErrorMessage(new Error(message))).toBe("模型服务拒绝了请求，请检查模型和参数");
    });
    test("does not replace a safe upstream message with a generic HTTP hint", () => {
        const message = `模型服务暂时不可用（HTTP 500）；上游：${detail}`;
        expect(generationErrorMessage(message)).toBe("模型服务暂时不可用，请稍后再试。");
        expect(generationErrorMessage("模型服务暂时不可用（HTTP 500）")).toBe("模型服务暂时不可用，请稍后再试。");
    });
    test("keeps details when moderation metadata is stored", () => {
        const message = `内容审核未通过；上游：${detail}`;
        const metadata = generationFailureMetadata(message, "test prompt");
        expect(metadata.errorDetails).toBe(CONTENT_MODERATION_MESSAGE);
        expect(metadata.generationErrorCode).toBe("sensitive_words_detected");
    });
    test("gives actionable hints for known upstream failures", () => {
        expect(generationErrorMessage(`模型服务暂时不可用（HTTP 503）；上游：model_not_found request id abc`)).toContain("更换模型");
        expect(generationErrorMessage(`模型服务拒绝请求；上游：image file too large 25MB`)).toContain("压缩图片");
    });
    test("upstream marker does not bypass URL hiding", () => {
        expect(generationErrorMessage("模型服务请求失败；上游：https://private.test")).toBe("模型服务请求失败");
    });
});
