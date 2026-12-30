export function NeutralFigure({ fill = "#F5B400" }: { fill?: string }) {
  return (
    <svg
      className="who"
      viewBox="0 0 400 225"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="400" height="225" fill={fill} />
      <circle cx="200" cy="92" r="38" fill="#F4F1EA" />
      <path
        d="M118 225c8-52 40-78 82-78s74 26 82 78z"
        fill="#F4F1EA"
      />
    </svg>
  );
}

export function HostFigure() {
  return <NeutralFigure fill="#F5B400" />;
}

export function PartnerFigure() {
  return <NeutralFigure fill="#0B7A83" />;
}

export function InvitedSeats({ hostName }: { hostName: string }) {
  return (
    <div
      className="people seats"
      role="img"
      aria-label={`${hostName} invited you. The second seat is yours`}
    >
      <div className="seat a">
        <HostFigure />
        <span className="tag">{hostName}</span>
      </div>
      <div className="seat b empty">
        <span>Your seat</span>
      </div>
    </div>
  );
}

export function SignUpSeats() {
  return (
    <div
      className="people seats"
      role="img"
      aria-label="You and the person you invite"
    >
      <div className="seat a">
        <HostFigure />
        <span className="tag">You</span>
      </div>
      <div className="seat b empty">
        <span>Whoever you invite</span>
      </div>
    </div>
  );
}

export function PairSeats() {
  return (
    <div className="people seats" role="img" aria-label="Two people on a call">
      <div className="seat a">
        <HostFigure />
        <span className="tag">Asha</span>
      </div>
      <div className="seat b">
        <PartnerFigure />
        <span className="tag">Kabir</span>
      </div>
    </div>
  );
}
