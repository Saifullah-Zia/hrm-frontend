import type { CSSProperties } from "react";
import styles from "./AuthCard.module.css";

/** Fixed illustration only. Real company data must never appear before login. */
const SAMPLE_TILES = [
  { label: "Checked in", value: "21 / 24", percent: 87 },
  { label: "On leave", value: "2", percent: 9 },
  { label: "Payslips ready", value: "24", percent: 100 },
];

const SAMPLE_ROWS = [
  { initials: "SA", name: "Sara Ahmed", detail: "Casual leave · 2 days", status: "Pending", waiting: true },
  { initials: "BK", name: "Bilal Khan", detail: "Checked in · 9:02 AM", status: "Present", waiting: false },
  { initials: "HR", name: "Hina Raza", detail: "October payslip", status: "Paid", waiting: false },
  { initials: "UM", name: "Usman Malik", detail: "Checked in · 8:57 AM", status: "Present", waiting: false },
];

const PIXEL_COLUMNS = 14;
const PIXEL_ROWS = 7;
const PIXEL_SIZE = 16;
const PIXEL_GAP = 3;

/**
 * Corner pattern taken from the dissolving top of the JCAT logo mark. The sequence is seeded so
 * the server and browser render identical markup.
 */
function buildPixels(): CSSProperties[] {
  let seed = 110_866;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pixels: CSSProperties[] = [];

  for (let row = 0; row < PIXEL_ROWS; row++) {
    for (let column = 0; column < PIXEL_COLUMNS; column++) {
      const fade = 1 - row / PIXEL_ROWS;
      const position = column / PIXEL_COLUMNS;
      if (next() > fade * fade * position * 1.25) continue;
      pixels.push({
        left: column * PIXEL_SIZE,
        top: row * PIXEL_SIZE,
        width: PIXEL_SIZE - PIXEL_GAP,
        height: PIXEL_SIZE - PIXEL_GAP,
        background: position > 0.6 ? "#fc0175" : position > 0.3 ? "#a11bb5" : "#5b3fd6",
        opacity: Number((0.08 + next() * 0.55 * fade).toFixed(2)),
      });
    }
  }
  return pixels;
}

const PIXELS = buildPixels();

export default function AuthProductPreview() {
  return (
    <aside className={styles.preview} aria-hidden="true">
      <div
        className={styles.pixels}
        style={{ width: PIXEL_COLUMNS * PIXEL_SIZE, height: PIXEL_ROWS * PIXEL_SIZE }}
      >
        {PIXELS.map((style, index) => (
          <span key={index} style={style} />
        ))}
      </div>

      <div className={styles.previewContent}>
        <h2 className={styles.previewHeading}>Attendance, leave and payroll in one place.</h2>
        <p className={styles.previewText}>
          Check in, request time off and download your payslip without chasing HR.
        </p>

        <div className={styles.board}>
          <div className={styles.boardHead}>
            Today at a glance
            <span className={styles.sample}>Sample data</span>
          </div>

          <div className={styles.tiles}>
            {SAMPLE_TILES.map((tile) => (
              <div key={tile.label} className={styles.tile}>
                <span className={styles.tileLabel}>{tile.label}</span>
                <strong className={styles.tileValue}>{tile.value}</strong>
                <div className={styles.bar}>
                  <span className={styles.barFill} style={{ width: `${tile.percent}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className={styles.rows}>
            {SAMPLE_ROWS.map((row) => (
              <div key={row.name} className={styles.row}>
                <span className={styles.avatar}>{row.initials}</span>
                <span className={styles.rowName}>{row.name}</span>
                <span className={styles.rowDetail}>{row.detail}</span>
                <span className={`${styles.pill} ${row.waiting ? styles.pillWait : styles.pillOk}`}>
                  {row.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
