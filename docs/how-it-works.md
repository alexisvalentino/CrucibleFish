# How CrucibleFish works, in plain terms

This page explains, without code, what CrucibleFish does with your inputs, how it simulates customers, how it picks an action, and where its biases are. Every number here is taken from the code, with a link to where it lives. The [README](<../README.md#how-it-works>) has the same material in reference form.

**The short version:** CrucibleFish creates 100 made-up customers, plays out 30 days using fixed rules about how likely each customer is to move to the next stage, and then picks one action using fixed thresholds. All of those numbers were set by hand, not learned from real launches. That is the main source of bias, and it's why the app asks you to test the result in the real world and log what happened.

## Contents

1. [What you type in, and what counts](#1-what-you-type-in-and-what-counts)
2. [The fictional customers](#2-the-fictional-customers)
3. [The 30 days](#3-the-30-days)
4. [How it picks an action](#4-how-it-picks-an-action)
5. [How much to trust the result](#5-how-much-to-trust-the-result)
6. [The real-world test](#6-the-real-world-test)
7. [Where the AI comes in](#7-where-the-ai-comes-in)
8. [Is it biased?](#8-is-it-biased)

## 1. What you type in, and what counts

There are two kinds of input.

- **Words:** the idea name, the target users, the offer and what people use today. **These don't change the simulation numbers.** Two ideas with the same market inputs get exactly the same result, whatever they are called. Only the optional AI review reads the words (see [section 7](#7-where-the-ai-comes-in)).
- **Market inputs:** who pays, the price and pricing model, what people pay today, how often they'd use it, how painful the problem is, how hard switching is, the channel, any trust worry, and for marketplaces, how many providers have signed up.

Each market input becomes a push up or down on certain customer moves. Some examples from [market.ts](<../src/engine/market.ts>):

| Input | What it changes |
| --- | --- |
| Used daily | More try it and keep using it, fewer drift away |
| Used rarely | Fewer try it or keep using it, more drift away, fewer pay |
| Trust worry about the home or children | Fewer try it, more give up during the trial |
| Urgent problem | More try it and keep using it |
| Hard to switch | Fewer start, but those who do cancel less |
| Paid ads | More hear about it, but colder leads try it less often |
| Free product | Easier to start, and nobody pays |

**How price is judged.** The price is compared with a reference: what people pay today if you entered it, otherwise a default per buyer type ($10 a month for consumers, $50 for small businesses, $20 for developers, $500 for enterprises). Each doubling of price above the reference lowers the chance of paying by the same step, with a floor and a ceiling. So $40 against a $10 reference counts as two doublings, and so is pushed down twice as hard as $20.

## 2. The fictional customers

Each run creates 100 customers in four fixed groups ([simulate.ts](<../src/engine/simulate.ts>)):

| Group | Share | What they're like |
| --- | --- | --- |
| Core Urban | 30% | Middle of the road on everything |
| Power User | 20% | High need, not very price-sensitive, very engaged |
| Budget | 25% | Very price-sensitive |
| Late Majority | 25% | Low need, need a lot of trust, poorly connected |

Each customer has five traits: need, price sensitivity, trust needed, connectedness and engagement. Each trait is the group's average plus a random wobble of up to 0.15 either way, on a 0 to 1 scale.

Each customer also has 6 contacts: 4 neighbours and 2 picked at random. Word of mouth travels along these.

On day 1, 8% of customers have already heard of the idea. In Customer Data mode, the starting mix comes from your own file instead. The file is reduced to group counts in your browser and never sent anywhere.

## 3. The 30 days

Every customer is always in one stage:

```text
hasn't heard → heard → trying → using → paying
                          ↓         ↓        ↓
                        stopped ←───┴────────┘
                          ↓   ↘ tries again
                         left
```

"Day-30 active", the main number, is the share of the 100 who are **using** or **paying** on day 30.

Each day, each customer gets one chance to move to the next stage. The chance of each move starts from a hand-set average daily rate:

| Move | Average daily chance |
| --- | --- |
| Hears about it | 6% |
| Tries it, after hearing | 5.5% |
| Starts using it, during a trial | 11% |
| Gives up, during a trial | 5% |
| Starts paying, while using | 5% |
| Drifts away, while using | 2% |
| Cancels, while paying | 1.5% |
| Leaves for good, after stopping | 6% |
| Tries again, after stopping | 2% |

These are averages over the default customers. A Power User's chances differ from a Budget customer's, and the market inputs move them further.

### The maths behind one move

The chances aren't added as percentages. Each one is turned into **log-odds**, a scale where pushes can be added safely, and back again:

```text
score  = the move's base rate, as log-odds
       + the customer's traits, through 15 drivers (Price Friction, Trust Blocker, Core Value, …)
       + market inputs (in total, at most 4 down and 1.5 up)
       + word of mouth from the 6 contacts
       + the AI nudge (AI-Assisted runs only, at most 1 either way)
       + the correction from your real tests

chance = 1 / (1 + e^(−score))
```

**What log-odds means.** Odds are "chances for" divided by "chances against": a 6% chance has odds of 6 to 94. Log-odds is the natural log of that, here ln(6/94) ≈ −2.75. Adding to the log-odds multiplies the odds. A push of +0.4 multiplies the odds by about 1.5, so 6% becomes about 8.7%.

This scale has two useful properties:
- a chance can never go below 0% or above 100%, however many pushes add up;
- a push of the same size has the most effect near 50%, and less near 0% or 100%.

**Word of mouth uses the same scale.** If 2 of a customer's 6 contacts are using the product, their chance of hearing about it gets a push of about 2.5 × 2/6 ≈ +0.8, which more than doubles the odds. Contacts who quit push the other way, making people more likely to quit.

**Marketplaces** also track providers. Providers sign up faster while demand is strong. While too few have signed up, customers start less and give up more often during their trial, because nobody can serve them.

### Luck, and why results repeat

Each customer's move each day is decided by a random draw. The 30 days are played out **5 times with different random draws** (called seeds), and the app reports:

- **P50:** the middle of the 5 results, shown as "N in 100 still using it on day 30";
- **P10 to P90:** the range of those results.

The draws are fixed. The same inputs always give the same result, and two ideas are compared on the same luck, so any difference between them comes from the inputs.

## 4. How it picks an action

The app picks one action with fixed rules, checked in this order ([simulate.ts](<../src/engine/simulate.ts>), `VERDICT_RULES`):

| Check | Action | What it means |
| --- | --- | --- |
| Day-30 active is 25 in 100 or more, and the range is 16 points or narrower | **Build small** | Make a thin version and test it with real people |
| The range is wider than 16 points | **Unclear** | The runs disagree too much; test before deciding |
| Day-30 active is under 10 in 100 | **Narrow it** | Aim at a smaller group or a simpler offer |
| Still rising by more than 0.4 points a day at the end | **Keep going** | It hasn't settled; let a real test run its full length |
| Anything else | **Fix first** | It has levelled off; fix the biggest blocker |

There is no "good idea" or "bad idea" result, by design. Each action says what to do next, and comes with a real-world test.

### Why it gave that action

- **What helps and what hurts:** each of the 15 drivers is switched off in turn, and the app records how much day-30 active changes. The biggest positive is "the biggest help"; the biggest negative is "the biggest blocker".
- **What would change the action:** the app tries other prices, channels and single fixes on the same random draws, and shows which ones change the action. These show how the rules respond, not what real customers would do.

## 5. How much to trust the result

All the daily rates in section 3 are guesses. These checks show how much the result depends on them.

| Check | What it does | What it tells you |
| --- | --- | --- |
| **If rates are off** | Reruns 24 times with all 9 rates shifted at random by up to 0.4 log-odds (so 6% could be anything from about 4% to 9%) | How often the action stays the same, such as "Keep going in 16 of 24" |
| **Risk register** | Moves each rate down and up on its own | Which guess the result depends on most |
| **What to test first** | Ranks those guesses by how much they matter per day of testing | Which guess to check first in the real world |
| **Check combinations** | Moves all the rates together, 60 runs | Whether some guesses only matter when combined |

## 6. The real-world test

This is where reality gets the final say.

1. **Start test** saves the prediction and the pass marks before the test starts. The default test is 40 people for 14 days. The marks are, in order of preference: your own, or a break-even point from your cost and price, or the model's own range. Using the model's range, the go mark is its middle day-14 result and the stop mark is its low end. For example: "Go if 8 or more of 40 are still using it; Stop if fewer than 4".
2. **Log result** asks how many people you tried it with and how many were still using or paying. The app grades it **Go**, **Fix** or **Stop** against the saved marks, so the marks can't be moved after seeing the result.
3. **How sure the grade is** uses only your count, never the model. With 5 of 40 against a go mark of 6, it says about 35 in 100 that the real rate clears the go mark. The maths behind it is a Beta(k + ½, n − k + ½) distribution, a standard way to turn "k out of n" into a chance.
4. **The correction** adjusts later runs of the same idea toward what really happened ([calibration.ts](<../src/engine/calibration.ts>)):

   ```text
   factor = (people who converted + 4) / (people the model expected + 4), kept between 0.25 and 4
   ```

   For example, if the model expected 6 of 40 and you got 3, the factor is (3 + 4) / (6 + 4) = 0.7, so later runs predict about 30% fewer. The "+ 4" stops one small test from swinging everything: on its own, 3 against 6 would halve the prediction. More tests add up and count for more.

   To apply the factor, the app moves one rate, "starts using it during a trial", until the day-14 prediction lands on the corrected number. Moving only one rate keeps the change easy to explain.
5. **Scores** (Brier score and log loss) measure how close the predictions were across all your tests, so over time you can see whether the model is getting better or worse for you.

## 7. Where the AI comes in

The AI never plays the customers. Earlier versions let it, and every idea landed at 42% to 49% day-14 activity, whatever the idea was ([research study](<research-study.md#theory-1-ai-written-customers-v1>)). Now:

- **AI review:** it reads your words and can nudge at most 3 rates per customer group, each by at most 1 log-odds. The rules-only result is always shown beside it.
- **Market evidence:** it finds facts on public web pages. A fact is kept only if its quote appears word for word on the page it came from, and you approve any input change.
- **Second opinion, Run Guide and write-up:** these only describe the run. Any number the AI writes that isn't in the run is flagged.

## 8. Is it biased?

Yes, in several known ways. Some are deliberate.

**Biases in the model**

1. **Every number was set by hand.** The daily rates, the driver strengths, the group mix and the 25, 10 and 16-point thresholds are all judgement calls. On the [34-case backtest](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) of real Southeast Asian launches, the model got 8 of 18 calls right, with an AUC of 0.42. AUC measures how well it ranks successes above failures, and 0.5 is a coin flip.
2. **It leans cautious.** Market inputs can push a chance down by up to 4 log-odds, but up by only 1.5. A problem can hurt the result more than an advantage can help it.
3. **Every idea starts with the same four customer groups,** in the same proportions, unless you upload your own customer data. A developer tool and a dating app start from the same population.
4. **It can't read the idea itself.** Ignoring a fancy description is fair, but it also ignores real substance. Only the AI review reads the wording, and its effect is capped.
5. **The range looks surer than it is.** P10 to P90 only covers luck, not wrong rates. On test data where the real answer was known, it contained that answer in 4 of 9 cases. The "If rates are off" range covers more, but its 0.4 margin is itself a guess.
6. **Customer Data mode pulls results toward the model's own rates.** On test data, customers really heading for 4% to 7% were forecast at 17% to 21%.
7. **The backtest is lopsided.** 30 of its 34 cases are free consumer apps, so it says little about business or paid products.

**Biases it protects you from**

- **Moving the goalposts:** the pass marks are frozen when you publish.
- **The model flattering a weak result:** "how sure" uses only your count.
- **One lucky or unlucky test swinging everything:** the "+ 4" in the correction.
- **Being swayed by a good pitch:** names and descriptions don't change the numbers.
- **AI enthusiasm:** the AI's nudges are capped, and invented numbers are flagged.

## What this adds up to

CrucibleFish is a structured way to find out which guess about your idea to test first, and what result should count as a pass. It doesn't predict success. The maths is simple and can be checked: chances on a log-odds scale, played out day by day on fixed random draws, and an action picked by fixed thresholds. The weak point is the hand-set starting numbers. Real test results, logged in the app, are what correct them over time.
