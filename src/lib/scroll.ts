/**
 * 스크롤 헬퍼.
 *
 * 라우트 전환은 `AppShell`이 알아서 맨 위로 올린다. 이 파일은 **라우트가 바뀌지 않는
 * 전환**(결과 화면의 3개 탭)에 필요하다 — 탭은 로컬 state라 pathname effect가 못 잡는다.
 *
 * 탭 패널은 언마운트가 아니라 `hidden` 토글이라 세 탭이 스크롤을 공유한다. 그래서 긴 탭
 * 아래쪽에서 짧은 탭으로 옮기면 브라우저가 위치를 잘라내고, 반대로 가면 탭 바 자체가
 * 화면 밖에 남는다. 어느 쪽이든 "눌렀는데 엉뚱한 곳이 보이는" 상태다.
 */

/**
 * 요소를 화면 위쪽으로 올린다. 없으면 문서 맨 위로.
 *
 * 맨 위가 아니라 **탭 바**로 올리는 이유: 탭 바 위에는 접수 안내와 신청 정보 요약이 있는데,
 * 탭을 누를 때마다 그것부터 다시 보게 하면 정작 누른 탭이 화면 아래에 남는다.
 *
 * `offset`은 상단 sticky 바에 가리지 않도록 빼 주는 여백이다. 바가 **고정되는 위치**만
 * 빼면 부족하다 — 바 자신의 높이까지 넘어야 앵커가 그 아래에 온다:
 *   `top-10`(40px) + 바 높이(`py-3` 24px + 본문 ~20px + `border-b` 1px ≈ 45px) ≈ 85px.
 * 여유를 둬 96px로 잡는다(글씨 크기를 키우면 바도 같이 커진다).
 */
export function scrollToAnchor(el: HTMLElement | null, offset = 96): void {
  if (!el) {
    window.scrollTo({ top: 0, behavior: "auto" });
    return;
  }
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
}
