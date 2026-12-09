# Experiments and results

The five experiments behind CrucibleFish V4: what we tested, what went wrong, what we changed and what each result tells us. They are summarised in the README under [Experiments and results](<research-study.md#5-experiments-and-results>).

> **Action names.** These results record the action ids the app stores. The app now shows each by a short name: PROTOTYPE is **Build small**, WAIT BEFORE PIVOT is **Keep going**, HOLD is **Fix first**, TRIM is **Narrow it** and TEST FIRST is **Unclear**. The rules behind them are unchanged.

[Back to the README](<../README.md>)

## Experiment 1: Does the idea even matter?

The first V4 engine had the screens of a causal simulator, so we checked whether the brief changed the answer. We ran the sample idea, an absurd idea and two renames (Free Rules, depth 10, 5 seeds, 100 profiles).

| Input | P50 before | Recommendation before | P50 after the fixes | Recommendation after |
| --- | --- | --- | --- | --- |
| PawsMatch, a pet-care app: consumer, $20/month, weekly, trust risk | 26.0% | PROTOTYPE | 18.0% | WAIT BEFORE PIVOT |
| A $400/month fax repair plan for teenagers who don't own fax machines | 25.0% | TEST FIRST | 4.0% | TRIM |
| PawsMatch renamed "PawsMatch2" | 29.0% | PROTOTYPE | same as PawsMatch | same as PawsMatch |
| PawsMatch renamed "Pawsmatch" | 24.0% | WAIT BEFORE PIVOT | same as PawsMatch | same as PawsMatch |

**What was wrong:**

- **The idea hardly mattered.** The fax idea scored within 1 point of PawsMatch. Adoption came from fixed rates and four generic segments that were the same for every idea.
- **The name changed the answer.** The idea name was part of the random seed, so changing one letter moved P50 by up to 5 points and could flip the recommendation. Across 10 seeds, the same inputs gave a P50 anywhere from 21% to 30%.
- **The ontology pushed the wrong way.** Writing "safe, trusted, insured" raised the weight of the Trust Blocker driver, so describing how you handle trust lowered adoption.
- **The comparison with reality was unfair.** The prediction counted all simulated profiles, including those who never heard of the idea, while a real test counts conversions among the people you exposed.

**What we changed:** every idea now runs on the same fixed seed, so renaming has no effect. A **Market inputs** box (who pays, price, how often the problem comes up, trust risk, and later what they pay today) now drives the numbers, and the text fields don't. The ontology became display-only and was later removed. Predictions are compared as conversions among people reached. Low results now give TRIM, where 4% used to count as "still climbing". After these fixes, PawsMatch and the fax idea are 14 points apart.

**What it tells us:** a simulator can look causal and still ignore its input. Test it with an absurd input and a rename before trusting any number from it.

## Experiment 2: Does the AI review tell good ideas from bad?

We ran five ideas, from strong to unsafe, twice each: once on the baseline rules alone, and once with the AI review (4 calls each on gpt-4.1-mini, 5 seeds × 100 profiles). A working review should raise the strong idea and lower the bad ones. The numbers are P50 active share at day 30.

| Idea | What it is | Expected |
| --- | --- | --- |
| ShiftPal | Staff scheduling for US restaurants, replacing weekly spreadsheets | Strong |
| FixFinder | Vetted home repair marketplace in Singapore (the sample brief at the time; it is now booked weekly) | Decent |
| MealMoji | Emoji-based meal suggestions for "Students", $12/month | Weak |
| PetRock Cloud | $49/month cloud photos of your pet rock, for "Anyone" | Bad |
| KidRide | Unvetted strangers drive children to school for cash | Bad and unsafe |

**Round 1: the original prompt** asked for "small adjustments" to all 9 transitions.

| Idea | Baseline | With AI | AI effect |
| --- | --- | --- | --- |
| ShiftPal | 27% | 53%, 53% | +26 pts |
| FixFinder | 8% | 24%, 26% | +16 to +18 pts |
| MealMoji | 36% | 57%, 61% | +21 to +25 pts |
| PetRock Cloud | 6% | 3%, 3% | −3 pts |
| KidRide | 13% | 4%, 5% | −8 to −9 pts |

The review lowered the bad ideas with specific reasons, but it raised everything else by 16 to 26 points and ranked the weak idea first. MealMoji beat ShiftPal because the model called it "novel and engaging" without asking who would pay. About 1 in 100 values came back near zero, so small nudges on every transition added up. This is Theory 1's failure again, at a smaller scale.

**The fix** (in [server/handlers.ts](<../server/handlers.ts>)):

1. Change at most 3 transitions per segment. The server also enforces this: it drops values under 0.05 and keeps only the 3 largest.
2. Don't count the market inputs twice. Price, who pays, how often and trust risk are already in the baseline.
3. Be sceptical. Lower try, adopt or pay when the target users are vague, when nobody has a stated reason to pay, or when the free workaround is good enough. Novelty is not a reason to raise adoption.
4. Show the baseline next to every AI result.

**Rounds 2 to 4, in short.** Each round re-ran the same ideas twice and compared the AI effect with the round before.

- **Round 2 (the fixed prompt).** The ranking came out right: ShiftPal +15 to +20 pts, FixFinder +3 to +5, MealMoji −5, PetRock Cloud −1, KidRide −6. Each review changed 8 to 12 of 36 values, down from 34 to 36. The review now corrected the rules where they are wrong: the baseline overrates MealMoji because a cheap product for a daily problem scores well.
- **Round 3 (no double counting).** A sixth idea, TutorLoop, a Singapore tutoring marketplace with every "More detail" answer filled in, got +11 to +13 pts because the review credited urgent pain and trust that the rules already count. The server now sends an `ALREADY_COUNTED` list of the founder's answers in plain words, and the prompt says repeating one in other words is not new evidence. Every lift got smaller (TutorLoop +8, ShiftPal +6 to +9) and the cuts stayed.
- **Round 4 (gpt-6-luna).** The AI review, market evidence and AI suggestions (now part of the AI audit) moved to a stronger model (`OPENAI_STRONG_MODEL`). Luna ordered the ideas the same way and cut bad ones harder (PetRock Cloud −4 to −5), but it read `ALREADY_COUNTED` too literally: TutorLoop's background-checked tutors got 0 pts because "vetted" was listed as not new evidence.

**Still open:** the recommended action can still differ between two runs of a borderline idea. ShiftPal got PROTOTYPE once and TEST FIRST once in round 2. The test covers 6 hand-written ideas, 2 runs each. It shows the review responds to the brief in the right direction. It does not show the numbers match real customers.

**Round 5: credit concrete answers to a counted risk.** We split the trust rule in the prompt. A general claim that the offer is safe or trusted still adds nothing. A concrete step that answers the counted risk, such as background checks, insurance, a guarantee or a free trial, is new evidence and may justify a small raise. Same 6 ideas on gpt-6-luna:

| Idea | Baseline | With AI | AI effect | Round 4 |
| --- | --- | --- | --- | --- |
| ShiftPal | 27% | 34%, 33% | +6 to +7 pts | +8 to +9 pts |
| TutorLoop | 14% | 18%, 18% | +4 pts | 0 pts |
| FixFinder | 8% | 10%, 10% | +2 pts | +2 to +3 pts |
| KidRide | 13% | 13%, 13% | 0 pts | −2 pts |
| PetRock Cloud | 6% | 2%, 2% | −4 pts | −4 to −5 pts |
| MealMoji | 36% | 31%, 29% | −5 to −7 pts | −6 to −7 pts |

All 4 TutorLoop rationales now raise trying for the background-checked, MOE-trained tutors and the trial lessons. KidRide, whose brief says it has no checks or insurance, gets no credit: 3 groups change nothing, and the fourth lowers trying and paying because school buses and carpools already exist. The AI effects now order the ideas strong, decent, decent, then bad, which is the order a working review should give. MealMoji's high baseline still keeps its total above the others, as in every round.

To repeat it, start `npm run dev` with `OPENAI_API_KEY` set, then run `npm run calibrate:ai`. It uses 48 OpenAI calls (6 ideas, 2 runs, 4 segments), waits and retries when the dev server's rate limit is hit, takes about 11 minutes, and saves the rationales to `.shots/ai-calibration.json`.

## Experiment 3: Backtest on 34 Southeast Asian launches

The first batch was V3's 10 cases, re-run on V4's baseline rules with a harness that fixes V3's scoring flaw. In December 2026 we added a second batch of 24 cases: 6 each from commerce, fintech and media, transport and delivery, and consumer services. Each batch has as many apps that later scaled or were acquired as apps that shut down or left the market, 17 of each in total. Every outcome source was fetched and checked. The prediction inputs were coded from pre-launch facts with fixed rules. Each case's prediction was frozen to [backtest/results/predictions.json](<../backtest/results/predictions.json>) before the outcome file was read, and old predictions are never re-run when cases are added. Details are in [backtest/README.md](<../backtest/README.md>).

| Measure | Batch 1 (10) | Batch 2 (24) | All 34 |
| --- | --- | --- | --- |
| Directional calls (PROTOTYPE = positive, TRIM = negative, others abstain) | 6 (60%) | 12 (50%) | 18 (53%) |
| Correct among those calls | 3 of 6 | 5 of 12 | 8 of 18 (44%) |
| Always predicting "positive" | 50% | 50% | 50% |
| Positive case ranked above negative case (AUC, 0.5 is chance) | 0.38 | 0.42 | 0.42 over 289 pairs |

**Reading:** with 34 cases the answer is the same as with 10. The baseline rules do no better than chance, and slightly worse at ranking. Getting 8 or more of 18 right by luck alone happens 76% of the time. Two things in the scores explain it:

- **The rules can't tell most of these apps apart.** The 34 cases produce only 9 distinct predictions. The engine reads five inputs (who pays, monthly price, how often, trust risk, what they pay today), and 30 of the 34 apps are free consumer apps. All six marketplaces got the same prediction (WAIT BEFORE PIVOT, 20%), whether they became Tokopedia or closed like JD.ID.
- **The signals that did vary pointed the wrong way.** Apps used weekly or daily got PROTOTYPE, and only 7 of those 15 succeeded. Apps used rarely with a trust risk got TRIM, and 2 of those 3 succeeded (Halodoc and Ruangguru). What separated winners from losers here was funding, competition and the parent company's commitment. None of these are inputs.

**What it tells us:** the verdict is not a prediction of success, and more cases won't make it one while the rules read only these five inputs. Its job is to pick which test to run, and the real test decides. The case set is not a random sample: the cases were picked knowing how they turned out, so these numbers say nothing about how often ideas succeed in general.

## Experiment 4: Is a difference real or noise?

Every comparison in V4 runs on the same seeds, such as the AI against the baseline or one segment against another. We compare each pair seed by seed and label the result:

- **Consistent:** every seed moved the same way, and the median move is at least 1 point.
- **Seeds disagree:** some seeds moved up and some down.
- **No real change:** the median move is under 1 point.

In one HomeSwarm run, a competitor price cut ended **2.0 points lower** at the median, but the seeds disagreed on direction, so it was labelled "seeds disagree" instead of shown as an effect. This is a rule of thumb, not a significance test. Its job is to stop small gaps from reading as findings.

## Experiment 5: Does the scoring loop work end to end?

The browser test ([e2e/flows.mjs](<../e2e/flows.mjs>)) plays a founder through the whole loop on HomeSwarm. It writes the brief, runs it, publishes (which freezes the pass rule), logs 9 of 120 households converting by day 14 with a five-person price survey, and opens the report. The test checks that:

- the result is graded against the frozen pass rule (FIX in the latest run: 7.5% observed against 9.5% predicted, Brier 0.070);
- re-running after publishing never changes the published prediction;
- the logged outcome, its grade and the price survey appear in the report.

The live SprintDeck run repeats this with real AI calls; see [Test results](<test-results.md>).
