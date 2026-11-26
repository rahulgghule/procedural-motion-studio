export function ComingSoon({ name, version }: { name: string; version?: string }) {
  return (
    <div className="placeholder">
      <div className="placeholder-card">
        <h2>{name} workspace</h2>
        <div className="hint">This workspace arrives in {version ?? "a later version"}. See the roadmap in PROJECT.md.</div>
      </div>
    </div>
  );
}
