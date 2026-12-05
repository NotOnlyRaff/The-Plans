export function OrbitalField() {
  return (
    <div className="cc-orbital-field" aria-hidden="true">
      <div className="cc-orbital-field__glow" />
      <svg viewBox="0 0 1200 480" preserveAspectRatio="none">
        <ellipse cx="600" cy="254" rx="560" ry="155" />
        <ellipse className="cc-orbital-field__broken" cx="600" cy="254" rx="450" ry="124" />
        <path d="M59 252c91-142 286-216 541-216s450 74 541 216" />
        <path d="M129 297c129 90 282 135 471 135s342-45 471-135" />
        <path className="cc-orbital-field__axis" d="M600 14v450M17 254h1166" />
        <g className="cc-orbital-field__marks">
          <path d="M600 70v20m0 328v-20M106 254h20m968 0h-20M231 139l12 12m726 218-12-12M231 369l12-12m726-218-12 12" />
          <circle cx="600" cy="99" r="3" /><circle cx="600" cy="409" r="3" />
          <circle cx="40" cy="254" r="3" /><circle cx="1160" cy="254" r="3" />
        </g>
      </svg>
    </div>
  );
}
