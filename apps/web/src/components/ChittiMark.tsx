import type { SVGProps } from "react";

/** The Chitti robot. Drawn in the current text color, with the eyes cut out of the head. */
export function ChittiMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="8 5 32 34" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
      <rect x="23" y="9.5" width="2" height="6" />
      <circle cx="24" cy="9" r="2.6" />
      <path
        fillRule="evenodd"
        d="M21 15h6a11 11 0 0 1 0 22h-6a11 11 0 0 1 0-22Zm-1.5 8.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Zm9 0a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z"
      />
    </svg>
  );
}
