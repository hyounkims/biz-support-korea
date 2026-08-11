/** 마스킹된 이름(예: "김*수")에서 성만 추출해 표시한다. "*" 없는 라벨(예: "신규신청")은 그대로 둔다. */
export function surnameOnly(maskedName: string): string {
  const i = maskedName.indexOf("*");
  return i === -1 ? maskedName : maskedName.slice(0, i);
}
