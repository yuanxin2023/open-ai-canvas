import { FluidOrb } from "@/components/ui/fluid-orb";

export type AgentOrbState = "idle" | "work" | "done";

/** 「工作中」对应运行和排队；「完成」对应已完成；其余（待命、等审批、失败、取消）都按待命画。 */
export function agentOrbStateForAvatar(avatarState: string): AgentOrbState {
    if (avatarState === "running" || avatarState === "queued") return "work";
    if (avatarState === "completed") return "done";
    return "idle";
}

/** 助手圆球沿用当前站点外观。 */
export function AgentOrb({ size = 60, color, className }: { size?: number; state?: AgentOrbState; color?: string; className?: string }) {
    return <FluidOrb size={size} color={color} className={className} />;
}
