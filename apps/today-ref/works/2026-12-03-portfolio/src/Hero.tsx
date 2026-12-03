import { motion, type MotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { type PointerEvent, useRef } from "react";

import { CropMarks } from "./CropMarks";
import { person, projects } from "./data";
import { nameRise, plateEnter, sceneTilt } from "./motion";
import { ScreenArt } from "./ScreenArt";

// 첫 화면 장면(연출층의 주인공, r5의 '첫 화면 전체를 장면 하나로'). 작업 판 여섯 장이 깊이를 달리해 떠 있고,
// 첫 화면을 내리는 동안 판들이 보는 사람 쪽으로 다가와 옆으로 지나간다.
// x는 화면 너비(vw), y는 화면 높이(vh) 기준 가운데에서 떨어진 거리, z는 깊이(px), turn은 등장할 때의 회전(도).
const plateSpots = [
  { x: -30, y: -20, z: -350, rotateY: 16, turn: -24 },
  { x: 27, y: -24, z: -950, rotateY: -14, turn: 18 },
  { x: -6, y: 8, z: -1600, rotateY: 6, turn: -12 },
  { x: 33, y: 16, z: -250, rotateY: -20, turn: 30 },
  { x: -34, y: 22, z: -1150, rotateY: 12, turn: -30 },
  { x: 8, y: -30, z: -2100, rotateY: -6, turn: 14 },
];

// 첫 화면을 내리는 동안 판이 다가오는 깊이(px). 이만큼이면 가장 먼 판도 화면 앞을 지나간다.
const flyDistance = 2700;

export function Hero() {
  const reduceMotion = useReducedMotion() ?? false;
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const nameOpacity = useTransform(scrollYProgress, [0.72, 0.95], [1, 0]);

  // 보조 연출 1: 커서 쪽으로 장면 전체가 최대 4도 기운다
  const tiltX = useSpring(0, sceneTilt);
  const tiltY = useSpring(0, sceneTilt);
  function handlePointerMove(event: PointerEvent) {
    if (reduceMotion || event.pointerType !== "mouse") return;
    const offsetX = event.clientX / window.innerWidth - 0.5;
    const offsetY = event.clientY / window.innerHeight - 0.5;
    tiltY.set(offsetX * 8);
    tiltX.set(-offsetY * 8);
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hero-name"
      onPointerMove={handlePointerMove}
      className={reduceMotion ? "relative h-svh" : "relative h-[260vh]"}
    >
      <div className="sticky top-0 h-svh overflow-hidden" style={{ perspective: 1000 }}>
        <motion.div className="absolute inset-0" style={{ transformStyle: "preserve-3d", rotateX: tiltX, rotateY: tiltY }}>
          <div aria-hidden className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
            {plateSpots.map((_, index) => (
              <Plate key={projects[index].slug} index={index} progress={scrollYProgress} reduceMotion={reduceMotion} />
            ))}
          </div>

          <motion.h1
            id="hero-name"
            className="absolute bottom-[7vh] left-0 overflow-hidden whitespace-nowrap font-title leading-[1.05] text-[26vw] md:text-[22vw]"
            style={{ opacity: reduceMotion ? 1 : nameOpacity, z: 0 }}
          >
            <span className="sr-only">{person.name}</span>
            <motion.span
              aria-hidden
              className="block -translate-x-[8vw]"
              initial={reduceMotion ? false : { y: "100%" }}
              animate={{ y: 0 }}
              transition={nameRise}
            >
              {person.name} — {person.name} —
            </motion.span>
          </motion.h1>
        </motion.div>

        {/* 휴대폰 너비에서는 판이 모이는 높이보다 위(14vh)에 두어 직함이 판 그림과 겹치지 않게 한다 */}
        <p className="absolute right-[6vw] top-[14vh] z-10 text-xl leading-snug md:top-[34vh] md:text-[28px]">
          <span aria-hidden className="mb-3 block">
            ↘
          </span>
          {person.roles[0]}
          <br />
          {person.roles[1]}
        </p>
        <p className="absolute left-[6vw] top-[14vh] z-10 text-[13px] font-bold text-muted md:top-[34vh]">작업 {projects.length}개 ↓</p>
      </div>
    </section>
  );
}

type PlateProps = { index: number; progress: MotionValue<number>; reduceMotion: boolean };

function Plate({ index, progress, reduceMotion }: PlateProps) {
  const spot = plateSpots[index];
  const z = useTransform(progress, [0, 1], [spot.z, spot.z + flyDistance]);
  // 화면 앞을 지나간 판은 사라진다(가까울수록 크게 보이다가 시야를 덮지 않게)
  const opacity = useTransform(z, [450, 850], [1, 0]);

  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ transformStyle: "preserve-3d" }}>
      {/* 불투명도 등장은 3D 자식이 없는 맨 안쪽 판에만 건다. 불투명도가 움직이는 요소는 자식을 평면으로 눌러 그려서,
          여기에 걸면 등장하는 동안 판의 깊이(spot.z)가 무시되었다가 끝나는 순간 뒤로 작아지며 순간이동한다. */}
      <motion.div
        style={{ transformStyle: "preserve-3d" }}
        initial={reduceMotion ? false : { z: -2600, rotateZ: spot.turn, x: `${spot.x * 0.8}vw` }}
        animate={{ z: 0, rotateZ: 0, x: "0vw" }}
        transition={plateEnter(index)}
      >
        <motion.div
          className="w-[clamp(150px,30vw,520px)]"
          style={{
            x: `${spot.x}vw`,
            y: `${spot.y}vh`,
            z: reduceMotion ? spot.z : z,
            rotateY: spot.rotateY,
            opacity: reduceMotion ? 1 : opacity,
          }}
        >
          <motion.div initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={plateEnter(index)}>
            <CropMarks>
              <ScreenArt project={projects[index]} />
            </CropMarks>
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  );
}
