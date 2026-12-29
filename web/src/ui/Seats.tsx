export function HostFigure() {
  return (
    <svg
      className="who"
      viewBox="0 0 400 225"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="400" height="225" fill="#F5B400" />
      <path d="M140 225V92a60 62 0 0 1 120 0v133z" fill="#2A1A2E" />
      <path
        d="M96 225c4-44 40-58 78-62h52c38 4 74 18 78 62z"
        fill="#A3274F"
      />
      <path d="M182 134h36v32a18 20 0 0 1-36 0z" fill="#B97A50" />
      <ellipse cx="200" cy="104" rx="38" ry="46" fill="#CC8D61" />
      <path
        d="M160 104c0-40 22-54 42-54 24 0 40 18 38 54-8-22-24-32-38-40-10 18-28 26-42 40z"
        fill="#2A1A2E"
      />
      <path
        d="M181 104h9M210 104h9"
        stroke="#2A1A2E"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M188 124c6 9 18 9 24 0z" fill="#fff" />
      <circle cx="200" cy="82" r="2.500" fill="#A3274F" />
      <path
        d="M162 122v8M238 122v8"
        stroke="#FFEFC2"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PartnerFigure() {
  return (
    <svg
      className="who"
      viewBox="0 0 400 225"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="400" height="225" fill="#0B7A83" />
      <path
        d="M88 225c4-42 42-58 82-62h60c40 4 78 20 82 62z"
        fill="#F1F4FA"
      />
      <path d="M180 134h40v34l-20 18-20-18z" fill="#8F5B3A" />
      <path
        d="M160 96c0-34 16-48 40-48s40 14 40 48v14c0 30-20 46-40 46s-40-16-40-46z"
        fill="#A96F48"
      />
      <path
        d="M160 108c4 14 12 16 22 14 10-6 26-6 36 0 10 2 18 0 22-14 2 34-18 52-40 52s-42-18-40-52z"
        fill="#231A1C"
      />
      <path
        d="M156 98c-4-40 18-58 46-58 30 0 46 20 42 58l-8-24c-20 4-44 2-60-8z"
        fill="#231A1C"
      />
      <path d="M190 132c6 6 14 6 20 0z" fill="#fff" />
      <g fill="none" stroke="#F1F4FA" strokeWidth="3">
        <circle cx="183" cy="100" r="12" />
        <circle cx="217" cy="100" r="12" />
        <path d="M195 99h10" />
      </g>
      <circle cx="183" cy="101" r="3" fill="#231A1C" />
      <circle cx="217" cy="101" r="3" fill="#231A1C" />
    </svg>
  );
}

export function SignInSeats() {
  return (
    <div
      className="people seats"
      role="img"
      aria-label="Asha is waiting. The second seat is yours"
    >
      <div className="seat a">
        <HostFigure />
        <span className="tag">Asha</span>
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
