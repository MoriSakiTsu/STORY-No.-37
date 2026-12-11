/** 通用加载骨架。 */
export function SkeletonLine({ width = '100%', height = 12 }: { width?: string; height?: number }) {
  return <span className="skeleton" style={{ width, height, display: 'block' }} />;
}

export function SidebarSkeleton() {
  return (
    <div className="sidebar-skeleton">
      <SkeletonLine width="46%" height={18} />
      <SkeletonLine width="100%" height={42} />
      <div className="skeleton-gap" />
      <SkeletonLine width="100%" height={52} />
      <SkeletonLine width="86%" height={52} />
      <SkeletonLine width="92%" height={52} />
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div className="chat-skeleton">
      <div className="skeleton-bubble skeleton-left" style={{ width: '46%' }} />
      <div className="skeleton-bubble skeleton-right" style={{ width: '38%' }} />
      <div className="skeleton-bubble skeleton-left" style={{ width: '56%' }} />
      <div className="skeleton-bubble skeleton-right" style={{ width: '30%' }} />
    </div>
  );
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="panel-skeleton">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="panel-skeleton-row">
          <SkeletonLine width="34%" height={14} />
          <SkeletonLine width="82%" height={10} />
          <SkeletonLine width="64%" height={10} />
        </div>
      ))}
    </div>
  );
}
