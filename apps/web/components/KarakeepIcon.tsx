import KarakeepIconSvg from "@/public/icons/logo-icon.svg";

// JynTau-资源屋品牌标识：保留图标 + 自定义中文品牌文字（替代上游英文 wordmark）
export default function KarakeepLogo({ height }: { height: number }) {
  return (
    <span className="flex items-center gap-2">
      <KarakeepIconSvg height={height} className="fill-foreground" />
      <span
        className="whitespace-nowrap font-semibold tracking-tight"
        style={{ fontSize: `${Math.round(height * 0.42)}px` }}
      >
        JynTau-资源屋
      </span>
    </span>
  );
}
