# Customer prediction roadmap

## Where the product is today

CrucibleFish currently runs practice scenarios with computer-created customers.
The rule policy or an AI model chooses actions for those synthetic customers;
reference rates and calibration constrain the result. The AI policy is not a
trained customer-behavior model, and the scenarios are not measured forecasts.

Keep that distinction visible in the product. A simulation can help a founder
compare assumptions, identify a useful real-world test, and decide what evidence
to collect next. It cannot establish what actual customers will do.

## Build toward narrow predictions

The long-term aim should be reliable predictions for a defined group, product,
action, and time window. It should not be a general claim to predict human
behavior.

### 1. Name the outcome before collecting data

Choose one outcome at a time and define it so two people would label the same
record the same way. Examples:

- Did an eligible person try the product within 7 days of seeing the offer?
- Was the person still using it 30 days after first use?
- Did the person pay within 60 days?

Record the denominator, observation window, product version, price, channel,
target group, and what counts as being exposed to the offer. “Interested” or
“likely to buy” is not a substitute for an observed outcome.

### 2. Collect trustworthy, consented observations

Record the smallest useful set of events: eligibility, actual exposure, action,
timestamp, product and offer version, channel, and the outcome at the defined
window. Keep missing outcomes distinct from negative outcomes. Use pseudonymous
identifiers, limit access and retention, and document consent and deletion
choices before using customer records for model training.

Do not train on synthetic customer choices as if they were real labels. Keep
founder-entered estimates and public-market signals separate from observed
customer outcomes.

### 3. Establish simple baselines

Start with a segment rate and a small, interpretable model such as logistic
regression, survival analysis for time-to-churn, or a discrete-choice model for
offers. Compare each model with a simple “same rate as before” baseline.

Split evaluation by time: train on earlier cohorts and evaluate on later
cohorts. Do not let events from the same customer or future period leak across
the split. Report sample count, outcome definition, time period, uncertainty,
and performance by important customer groups.

Measure probability quality with Brier score or log loss and calibration plots;
also report decision-specific errors such as missed conversions or false
positive demand. A ranking that looks good is not enough if its probabilities
are overconfident.

### 4. Learn the effect of a change with experiments

A prediction of what customers may do is different from an estimate of what a
price, feature, or message caused. When founders need to compare pivots, use
small randomized tests or defensible holdouts where practical. Preserve which
customers were offered which version and when. Treat observational comparisons
as vulnerable to selection and confounding.

### 5. Add neural models only when the evidence supports them

Once there is enough representative, longitudinal data, evaluate a sequence or
neural model against the baselines on the same future cohorts. Add contextual
features only when they are available at prediction time, consented, useful,
and safe to retain. Keep the simpler model if the neural model does not improve
future-cohort performance or decision quality.

Before showing a model prediction, check calibration, subgroup error, changes
in the data over time, and whether the new case resembles training data. Show a
wide range or abstain when the evidence is thin or the case is outside the
model's experience.

## What founders should see

Translate a validated prediction into plain language:

- **Likely outcome:** a probability or range for the defined group and time
  window, with the sample size.
- **Why:** the strongest measured factors and the evidence period.
- **Confidence:** how wide the uncertainty is and whether this case differs
  from the training data.
- **Next step:** the smallest real-world test that could change the decision.
- **Decision rule:** what observed customer behavior would support keeping,
  changing, or stopping the idea.

Do not turn a model score into “customers love it,” “go for it,” or “pivot now”
unless a real-world decision rule and adequate evidence support that wording.
Keep recommendations distinct from predictions and causal claims.

## Research that informs the direction

- Context-aware engagement research found that behavioral history and momentary
  context helped predict engagement on one social platform. The result is
  platform-specific; it supports testing context and history, not copying its
  model into a startup simulator. [Peters et al., *Context-Aware Prediction of
  User Engagement on Online Social Platforms*](https://arxiv.org/abs/2310.14533).
- A deep product-choice model was evaluated on retailer transaction data and
  experimental price variation. The useful lesson is to pair customer histories
  with real outcome and intervention data. [Gabel & Timoshenko, *Product Choice
  with Large Assortments*](https://pubsonline.informs.org/doi/10.1287/mnsc.2021.3969).
- Prediction confidence can become unreliable when real customer data differs
  from training data. Calibration and a check for distribution shift belong in
  the product plan from the beginning. [Park et al., *Calibrated Prediction
  with Covariate Shift*](https://proceedings.mlr.press/v108/park20b.html).
