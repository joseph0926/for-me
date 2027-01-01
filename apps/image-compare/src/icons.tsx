const icons = {
  pen: "m4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4M4 16l4 4",
  arrow: "M4 20 20 4M7 4h13v13",
  move: "M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m14-6 3 3-3 3M9 19l3 3 3-3",
  erase: "M3 13 14 2l8 8-11 11H8l-6-6 1-2Zm5-5 8 8M9 21h13",
  undo: "M9 5 3 11l6 6M3 11h11a6.5 6.5 0 0 1 6.5 6.5",
  redo: "m15 5 6 6-6 6m6-6H10a6.5 6.5 0 0 0-6.5 6.5",
  show: "M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hide: "M3 3 21 21M9 5q7-2 13 7l-3 4M6 7l-4 5q6 10 15 6",
  trash: "M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  file: "M14 3H5v18h14V8Zm0 0v6h5M9 13h6m-6 4h4",
  reset: "M4 11a8 8 0 1 1 2 7M4 5v6h6",
  photo: "M3 4h18v16H3ZM3 16l5-5 4 4 3-3 6 6M16 8h.1",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
  check: "m5 12 5 5L20 6",
};
export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
