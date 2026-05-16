/**
 * Fisher-Yates 셔플 + "제자리 금지" 검증 (SPEC §3.4).
 *
 * 검증을 생략하면 운 나쁘게 일부 조각이 제자리에서 시작될 수 있고,
 * 사용자 체감 품질에 직결되므로 do-while로 반드시 통과시킨다.
 *
 * 순수 함수 — 동일 입력에 대해 매번 다른 결과를 내지만 외부 상태 변화 없음.
 */

/**
 * 0..n-1을 셔플한 순열을 반환한다.
 * 어떤 인덱스 i에 대해서도 result[i] !== i 인 순열만 반환.
 * n >= 2 일 때만 의미 있음 (n=1은 항상 제자리라 무한 루프 가능 → 호출자 책임).
 */
export function shuffleNoFixedPoint(n: number): number[] {
  if (n < 2) {
    throw new Error(`shuffleNoFixedPoint: n must be >= 2, got ${n}`);
  }
  let order: number[];
  do {
    order = fisherYates(n);
  } while (hasFixedPoint(order));
  return order;
}

function fisherYates(n: number): number[] {
  const arr: number[] = new Array(n);
  for (let i = 0; i < n; i++) arr[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i] as number;
    arr[i] = arr[j] as number;
    arr[j] = tmp;
  }
  return arr;
}

function hasFixedPoint(order: number[]): boolean {
  for (let i = 0; i < order.length; i++) {
    if (order[i] === i) return true;
  }
  return false;
}
