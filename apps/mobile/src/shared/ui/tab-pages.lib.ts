/** 옆 탭으로 넘어가는 움직임의 계산 — 거리는 화면 단위, 속도는 1초에 움직인 거리 */

const TURN_RATIO = 0.3
const TURN_VELOCITY = 350
const SHORTEST_MS = 200
const LONGEST_MS = 320

/** 놓았을 때 넘길지 — 멀리 밀었거나, 짧아도 그 방향으로 튕겼으면 넘긴다 */
export function shouldTurn(shifted: number, velocity: number, width: number): boolean {
  const isFlick = Math.abs(velocity) > TURN_VELOCITY
  // 되돌리며 놓은 것은 넘기지 않는다
  if (isFlick) return velocity * shifted > 0
  return Math.abs(shifted) > width * TURN_RATIO
}

/**
 * 놓은 뒤의 움직임. 손가락이 움직이던 빠르기로 시작해 부드럽게 멎는다.
 * 늘 같은 시간에 끝내면 천천히 밀다 놓았을 때 화면이 갑자기 튀어 나간다.
 */
export function planSettle(
  remaining: number,
  velocity: number,
  width: number,
): { duration: number; easing: (time: number) => number } {
  const distance = Math.abs(remaining)
  if (distance < 1) return { duration: 0, easing: (time) => time }
  // 가는 쪽으로 움직이던 빠르기만 이어받는다
  const speed = Math.max(0, velocity * Math.sign(remaining)) / 1000
  const calm = SHORTEST_MS + (LONGEST_MS - SHORTEST_MS) * Math.min(1, distance / width)
  const duration =
    speed > 0
      ? Math.max(SHORTEST_MS, Math.min(calm, (3 * distance) / speed))
      : calm
  // 시작 기울기가 3을 넘으면 지나쳤다가 되돌아온다
  const slope = Math.min(3, Math.max(0.9, (speed * duration) / distance))
  return {
    duration,
    easing: (time) =>
      (slope - 2) * time ** 3 + (3 - 2 * slope) * time ** 2 + slope * time,
  }
}
