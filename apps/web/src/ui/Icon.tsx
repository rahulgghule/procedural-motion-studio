/**
 * Extral Studio branding. The logo files in public/brand are used exactly as provided
 * (original proportions; width follows the height set in CSS). UI icons come from lucide-react.
 */
export function BrandLogo({ className, icon = false }: { className?: string; icon?: boolean }) {
  return (
    <img className={`brand-logo ${className ?? ""}`} src={icon ? "/brand/extral-icon.png" : "/brand/extral-studio-logo.png"}
      alt="Extral Studio" title="Extral Studio" draggable={false} />
  );
}
