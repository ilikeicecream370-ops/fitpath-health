import type { Answers } from "../lib/health";

export function Portrait({ sex }: { sex: Answers["sex"] }) {
  const ponytail = sex === "female";
  const hair = "#153e38";
  const skin = "#ffc08b";
  return (
    <svg className="portrait" viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="39" fill="#e4f2e8" />
      <circle cx="61" cy="19" r="9" fill="#ffd291" />
      <path
        d="M3 50 16 31 34 52 58 33 77 50Q70 76 40 79Q10 76 3 50"
        fill="#b3daca"
      />
      {ponytail && (
        <path d="M30 21Q10 12 13 39Q15 49 8 52Q24 61 25 41Z" fill={hair} />
      )}
      <path d="M22 34Q17 10 40 9Q62 8 58 35Z" fill={hair} />
      <path
        d="M10 65Q14 54 33 51H47Q65 54 70 65Q40 93 10 65"
        fill={ponytail ? "#df613d" : "#107660"}
      />
      <path d="M33 43V52L40 60L47 52V43" fill="#ed915e" />
      <path
        d="M25 32C17 27 19 42 26 40Q30 51 40 51T54 40C61 42 63 27 55 32V20H25Z"
        fill={skin}
      />
      <path
        fill={hair}
        d={
          ponytail
            ? "M23 34Q17 11 39 11T57 34L52 28Q45 27 39 18Q36 26 27 28Z"
            : "M23 33L19 14L26 16L25 8Q35 13 45 8Q62 5 57 33L53 30L50 20Q40 26 28 23L26 31Z"
        }
      />
      <g stroke={hair} strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M33 32v2m14-2v2M36 41q4 4 8 0" />
        <path d="M21 58l3 15m35-15-3 15" strokeWidth="5" />
      </g>
      <path
        d="M30 52L40 61L50 52M40 61V78"
        fill="none"
        stroke="#fff2cc"
        strokeWidth="2"
      />
    </svg>
  );
}
