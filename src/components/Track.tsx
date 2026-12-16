type Props = { screens: number; children: React.ReactNode };

export function Track({ screens, children }: Props) {
  return (
    <div className="track" data-track style={{ "--screens": screens } as React.CSSProperties}>
      <div className="frame">
        <div className="pane" data-pane aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
