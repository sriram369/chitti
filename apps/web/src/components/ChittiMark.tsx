import type { SVGProps } from "react";

/** The Chitti robot from assets/mark.svg, in the current text color. */
export function ChittiMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="162 135 700 700"
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
    >
      <path d="M490 206h44v98h-44z" />
      <circle cx="512" cy="206" r="52" />
      <path
        fillRule="evenodd"
        d="M392 304h240a192 192 0 0 1 192 192v128a192 192 0 0 1-192 192H392a192 192 0 0 1-192-192V496a192 192 0 0 1 192-192Zm4 184a52 52 0 0 0-52 52v40a52 52 0 0 0 104 0v-40a52 52 0 0 0-52-52Zm232 0a52 52 0 0 0-52 52v40a52 52 0 0 0 104 0v-40a52 52 0 0 0-52-52Z"
      />
    </svg>
  );
}
