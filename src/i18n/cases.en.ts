export const CASES_EN: Record<
  string,
  { maskedName: string; storyLine: string; noticeText: string; reasons: string[]; outcomeLabel: string }
> = {
  E23EA0053E54: {
    maskedName: "Bae*jin",
    storyLine: "The credit score is low, but a record of repaying policy funds on time offset the risk signals.",
    noticeText:
      "The review result meets the support criteria. The predicted risk is 0.17% (grade A), within the allowed threshold (17.7%). Main positive factor: record of repaying policy funds on time (counted as positive).",
    reasons: [
      "Record of repaying policy funds on time (counted as positive)",
      "The applied fund type has relatively low risk",
      "The industry average default rate is relatively low",
    ],
    outcomeLabel: "Repaid normally",
  },
  FD0B63036329: {
    maskedName: "Sim*su",
    storyLine:
      "The credit score was good, but high sales volatility was flagged as a risk signal. This is a case that a credit score alone would not have screened out.",
    noticeText:
      "Support is not possible in this review. The predicted risk of 96.65% (grade E) exceeds the allowed threshold (17.7%). Main reason: not enough financial history. If the related information changes, you can reapply for a new review, and if you disagree with the result, you can file an appeal.",
    reasons: [
      "Not enough financial history",
      "Past overdue record on policy funds",
      "Monthly sales volatility is high compared with the industry average",
    ],
    outcomeLabel: "Defaulted (closed)",
  },
  "212F70A5B3D7": {
    maskedName: "Song*min",
    storyLine: "Stable sales and a long enough time in business were both confirmed.",
    noticeText:
      "The review result meets the support criteria. The predicted risk is 0.18% (grade A), within the allowed threshold (17.7%). Main positive factor: record of repaying policy funds on time (counted as positive).",
    reasons: [
      "Record of repaying policy funds on time (counted as positive)",
      "Credit score is good",
      "The applied fund type has relatively low risk",
    ],
    outcomeLabel: "Repaid normally",
  },
  C9ED05411A7A: {
    maskedName: "Lee*min",
    storyLine:
      "Risk factors and offsetting factors are about equal in size, so the decision is close. There were many overdue records.",
    noticeText:
      "This falls in the automatic decision boundary zone, so a reviewer will check it. The predicted risk is 17.7% (grade D1). Factor for review: credit score is lower than the average for the same industry.",
    reasons: [
      "Credit score is lower than the average for the same industry",
      "The applied fund type has relatively high risk",
      "The industry average default rate is relatively high",
    ],
    outcomeLabel: "Repaid normally",
  },
  "5114EF1BA650": {
    maskedName: "Seo*su",
    storyLine:
      "This is an early-stage business with almost no financial history, but it could be assessed using other factors such as sales and time in business.",
    noticeText:
      "The review result meets the support criteria. The predicted risk is 7.48% (grade A), within the allowed threshold (17.7%). Main positive factor: record of repaying policy funds on time (counted as positive).",
    reasons: [
      "Record of repaying policy funds on time (counted as positive)",
      "Not enough financial history",
      "The applied fund type has relatively low risk",
    ],
    outcomeLabel: "Repaid normally",
  },
  DF29D40713E4: {
    maskedName: "Jeon*yeong",
    storyLine:
      "An overdue record was flagged as the biggest risk signal. There are circumstances the model may miss, so this case needs a reviewer's check.",
    noticeText:
      "Support is not possible in this review. The predicted risk of 64.71% (grade D2) exceeds the allowed threshold (17.7%). Main reason: past overdue record on policy funds. If the related information changes, you can reapply for a new review, and if you disagree with the result, you can file an appeal.",
    reasons: [
      "Past overdue record on policy funds",
      "Credit score is lower than the average for the same industry",
      "Monthly sales volatility is high compared with the industry average",
    ],
    outcomeLabel: "Repaid normally",
  },
};
