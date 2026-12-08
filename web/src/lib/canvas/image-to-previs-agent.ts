import { canvasNodeMentionToken, canvasResourceMentionToken, type CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import { modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { resolveModelChannel, selectableModelsByCapability, type AiConfig } from "@/stores/use-config-store";

export const IMAGE_TO_PREVIS_AGENT_INSTRUCTION = [
    "请把这张画布图片复现为世界引擎里可编辑的 3D 场景，而不是把图片放进世界引擎。",
    "先调用 canvas_inspect_image 读取该图片的真实画面，不能根据节点标题、提示词或文件名猜测内容。",
    "如果工具列表中没有 canvas_inspect_image，立即停止并报告当前模型不支持图片输入；不要改用 image_text_detect，因为它只准备文字识别请求，不会把画面交给模型。",
    "然后调用 canvas_get_state 和 previs_scene_read 读取画布及世界引擎状态：如果已有对应世界引擎场景就更新它，否则调用 previs_scene_create 创建一个空场景。写入前用 previs_scene_read 的 manual=rules、manual=setup、manual=actors 读世界引擎说明书。",
    "根据实际观察，用 previs_apply_patch 建立可移动的语义对象：逐个还原人物数量、人物/道具/环境的前后景关系、站位、朝向、相对尺度、姿态和动作；用相机、镜头构图、灯光和环境设置还原画面视角与氛围。",
    "人物必须使用 actor，对象必须能在世界引擎中单独移动、旋转和调整姿态；不要只写一段描述，也不要把原图作为 billboard、背景板、参考平面或任何图片对象加入场景。",
    "普通图片中的人物不是角色卡：使用 actor 的 name、archetype、pose 和 position 描述即可，禁止传 characterName、characterAssetId、characterVersionId 或 referenceNodeId。只有 canvas_get_state 明确返回 workflowKind=character 且三个角色卡 ID 完整匹配时，才允许角色绑定。",
    "完成后重新读取世界引擎场景确认对象数量、空间布局和镜头设置，并明确说明无法从图片确认的部分。",
].join("\n");

export function buildImageToPrevisAgentPrompt(reference: CanvasResourceReference) {
    return `${canvasResourceMentionToken(reference)}\n${IMAGE_TO_PREVIS_AGENT_INSTRUCTION}`;
}

export function buildImageToPrevisDisplayText() {
    return "根据此图生成世界引擎场景";
}

export function buildImageToPrevisPrefill(reference: CanvasResourceReference) {
    if (!reference.nodeId || reference.kind !== "image") throw new Error("缺少可用的画布图片引用");
    return {
        text: buildImageToPrevisAgentPrompt(reference),
        displayText: `${canvasNodeMentionToken(reference.nodeId)}\n${buildImageToPrevisDisplayText()}`,
        canvasReferenceNodeId: reference.nodeId,
        autoSubmit: false,
        requiresVision: true,
    };
}

// Keep editable user text and its visible image mention together. Removing the
// mention cancels this image workflow; appending to an existing draft keeps it.
export function resolveImageToPrevisDraft(draft: string, prefill: { requiresVision?: boolean; canvasReferenceNodeId?: string } | null | undefined) {
    const nodeId = prefill?.canvasReferenceNodeId;
    if (!prefill?.requiresVision || !nodeId || !draft.includes(canvasNodeMentionToken(nodeId))) return null;
    return { text: `${draft}\n\n${IMAGE_TO_PREVIS_AGENT_INSTRUCTION}`, displayText: draft, canvasReferenceNodeId: nodeId, requiresVision: true };
}

export function modelSupportsImageInspection(config: AiConfig, model: string) {
    return (modelCapabilityConfigFor(config, model).text?.references.maxImages || 0) > 0;
}

/** Only the explicitly selected, available system route may execute this draft. */
export function selectImageInspectionModel(config: AiConfig, preferredModel: string) {
    const textModels = selectableModelsByCapability(config, "text");
    const canCloudAgentUse = (model: string) => resolveModelChannel(config, model).scope === "system" && modelSupportsImageInspection(config, model);
    return preferredModel && textModels.includes(preferredModel) && canCloudAgentUse(preferredModel) ? preferredModel : "";
}
