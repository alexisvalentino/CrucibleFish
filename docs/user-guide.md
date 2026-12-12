# CrucibleFish user guide

Every screen and control, step by step, with screenshots and two worked examples. The overview, roadmap and technical reference are in the [README](<../README.md>).

- [How to use it](#how-to-use-it)
- [Example run: HomeSwarm](#example-run-homeswarm)
- [Second example: SmokeCircle](#second-example-smokecircle)

## How to use it

```mermaid
flowchart LR
    A[Write the brief] --> B[Set your pass rule]
    B --> C[Run: AI-Assisted or Baseline]
    C --> D[Read the action, range and plan]
    D --> E[Explore drivers, segments, AI audit]
    E --> F[Start test: prediction and pass marks saved]
    F --> G[Run the 14-day test]
    G --> H[Log result: Go / Fix / Stop]
    H --> I[From the first test: correct the rates]
```

### 1. Write the brief

Fill in the **Idea & Data** tab:

- **Idea name**, **Target first users**, **Core offer** and **Current workaround** (required, because every suggested test is built around beating it).
- **Launch region** (optional). Empty means Global. It shapes searches, the AI review and the report, but not the rule-based numbers.
- **Proposed change** (optional).
- **Fill from your website** (optional): enter your product page. The server reads it once (1 Firecrawl credit and 1 model call) and fills only the fields that are empty, using only facts the page states. IP addresses, local hosts and restricted sites are refused.

Then answer the **Market inputs**. They are the only part of the brief the rules read.

- **Who pays:** consumer, small business, enterprise or developer.
- **How you charge** and the **currency** (20 currencies, converted to USD at fixed rates only to compare prices). The price fields change with the model:

  | Model | You enter | Compared as |
  | --- | --- | --- |
  | Subscription | price per month or per year | the monthly amount |
  | One-time | price paid once | spread over 12 months |
  | Commission | fee %, order value, orders per month, who pays the fee | what the buyer pays per month; a fee the provider pays is invisible to the buyer |
  | Pay per use | price per use, uses per month | uses × price |
  | Per seat | price per seat, seats | against a per-seat reference × seats |
  | Freemium / trial | paid plan per month, free tier or free trial | the paid plan; more people start, fewer pay (a free tier more so than a trial) |
  | Free / ads | optional ad revenue per active user | nobody pays; ads count only toward revenue |

- **They pay today / month** (optional, right under the price): what customers spend on their current option. Every price is judged against it when it's set.
- **How often the problem comes up:** daily, weekly, monthly or rarely.
- **More detail** (optional; empty means the middle answer): how painful the problem is, the effort to switch, how you'll reach the first users (own network, communities, paid ads or direct sales), what customers trust you with (money, home access, children, health, personal data), and for marketplaces the provider side (providers needed, signed up at the start, how easy they are to sign up).

Step 1 also asks about any **regulated products** you sell, advertise or help people use (tobacco or vapes, alcohol, gambling, medicine, finance, weapons, adult content). Like the idea description, this doesn't change the numbers. It tells the AI audit to check legal, app store and ad rules, and the report shows a warning.

A line under the price shows what the model compares, for example "15% of each S$80 order, paid by the provider works out to S$80/month per buyer, compared with S$80/month (the order spend without your fee)". Each price is judged against what they pay today if you give it, otherwise the order value for a commission, otherwise a typical price for the buyer type. Every rule behind these answers is hand-set and listed in the Assumptions tab.

<table align="center"><tr><td align="center">
<img src="pricing-models.png" alt="Market inputs for a commission in SGD, with the fee check" width="260" />
<br /><sub>Market inputs for a commission priced in SGD</sub>
</td></tr></table>

**Not sure on price?** **Check 7 prices** re-runs the setup at 7 values of your main price (or 7 fee rates for a commission) plus yours, and shows the share paying on day 30 and the simulated revenue per 1,000 people in your currency. **Set price** on a row applies it. Prices within one simulated customer of the best are named as ties, because smaller gaps are noise. When the provider pays a commission and no provider side is set, it says it can't pick a fee, since buyers never see that fee. It runs locally, with no AI calls.

### 2. Set your pass rule

Step 4 shows the rule in plain words first: offer it to N real people, count how many are still using it or paying after 14 days, and what each count means (**Go**, **Fix** or **Stop**). Under **Change the marks or add your costs** you can set **go at** N or more and **stop below** M yourself. The test has 40 people unless 40 would put the go mark at 1 or 2, which a person or two either way could flip. Then it grows to the smallest size, in steps of 10 up to 400, where the go mark is 5 or more, and the plan says why and what reaching that many people costs. Marks you type yourself keep the test size they were set at. Enter what reaching one person costs you (ads, outreach time, samples) and how many months a customer stays (default 6), and the marks come from break-even: go when enough pay to cover the cost of reaching everyone in the test, stop below half of that. This is the recommended default, because it says what the business needs rather than what the model guesses. Without a cost, the model suggests marks from its own range. You can always set your own. Publishing freezes the rule, so the result can't move the bar.

### 3. Run it

- **AI-Assisted** is selected by default when the server has an OpenAI key. One model call per customer group (4 in all) proposes at most 3 bounded changes each, and the simulation then runs locally. The summary strip shows the baseline next to the result, for example "Baseline 8.0% (AI +7.0 pts)", with a noise label.
- **Baseline** uses fixed rules only, with zero AI calls. The same inputs always give the same result.
- **Customer Data** starts the profiles from where your own customers are now. Upload a CSV or JSON file under **Advanced**; it is reduced to group counts in your browser. **Download the CSV template** for the columns: `status` (required: unaware, heard, trying, using, paying, stopped or left), `activeDaysLast30`, `featuresUsed` (separated by semicolons), and `ageBand` and `region`, which don't change the numbers yet. Other columns, such as names or emails, are removed. The template's 6 example rows are refused until you add your own (10 to 10,000). Because it starts from real progress, a Customer Data result isn't comparable with a Baseline run of the same idea.

**Advanced** also holds causal depth (5, 10 or 15 drivers), seeds (2 to 12) and profiles (10 to 400). The defaults are 10, 5 and 100.

### 4. Read the result

Click the **ⓘ** next to the action, in the summary strip, the Run Guide or the report, to see the explanation below in the app, with this run's action marked. It has three parts.

#### What the action means

> Every run ends with one of five actions. Each one says what to do next, not whether the idea will succeed.

The action is advice about your next step, worked out from simulated customers. Even **Build small**, the best one, only means the idea has earned a small real build and test. It doesn't mean the idea will work, and **Narrow it** doesn't mean it will fail. All five end in the same 14-day test with real people; they differ in what you do before it. "Active" below means a simulated customer is still using it or paying for it on day 30.

| Action | What to do | When the app gives it |
| --- | --- | --- |
| **Build small** | Build the smallest version that works, charge for it, and test it with real people. | 25% or more of simulated customers are active on day 30, and the runs agree |
| **Keep going** | Don't build yet and don't change the idea yet. Test the offer as it is; it was still growing when the simulation ended. | 10% to 25% are active and the number is still rising (more than 2.8 points a week) |
| **Fix first** | Don't build more yet. Fix the one thing holding people back, then test. | 10% to 25% are active and the number has stopped rising |
| **Narrow it** | Don't build it as it is. Narrow it to one group, one job or a different price, then test. | Fewer than 10% are active on day 30 |
| **Unclear** | The simulation can't call it. Test with real people before building anything. | The simulated runs end more than 16 points apart |

Saved runs, backups and the CSV keep the older ids (PROTOTYPE, WAIT BEFORE PIVOT, HOLD, TRIM, TEST FIRST in the same order), so older data still loads.

#### Your next step

The Run Guide and page 1 of the report open with **Your next step**:

1. One sentence on what to do, for example "Don't build more and don't change the idea yet. First find out whether people will pay $300/month."
2. This week's steps, each with how long it takes: write a one-page offer, find people (and where to find them, from your channel or the best one the simulation tried), fix the first problem, run the offer, count on day 14, and log the count.
3. What the day-14 count means: **Go**, **Fix** or **Stop**.

There is one first fix, and every part of the screen names the same one. It is whichever adds most to day-30 active on the same seeds: the worst blocker, removing the trust worry, or making switching easy. In "What would make this a go?" it is marked **In your plan**.

<table align="center"><tr><td align="center">
<img src="next-step.png" alt="Your next step for HomeSwarm" width="400" />
<br /><sub>Your next step at the top of the Run Guide: the decision, this week’s steps and what the day-14 count means</sub>
</td></tr></table>


<table align="center"><tr><td align="center">
<img src="action-help.png" alt="The five actions explained in the app" width="300" />
<br /><sub>Click ⓘ next to the action to see what each one means</sub>
</td></tr></table>

#### Reading the numbers

These are the numbers shown beside the action:

| Label | What it means |
| --- | --- |
| **P50 active** | The middle result: the share of simulated customers still using or paying on day 30 |
| **P10–P90** | 8 in 10 simulated runs end inside this range. It only varies the random seed, so it shows run-to-run noise, not whether the hand-set rates are right |
| **If rates are off** | The same idea re-run 24 times with every hand-set daily rate moved by up to about ×1.5 either way. It shows the day-30 range and how many of the 24 keep the same action, for example "Build small in 9/24". A low count means the action rests on the hand-set rates |
| **Hand-set rules** label | What the action and P50 rest on: **Hand-set rules**, **Hand-set + AI review** or, after you log tests, **Corrected by N tests**. Hover for what is still hand-set. Driver strengths are always marked **Hand-set** |
| **Baseline** | On AI-Assisted runs, the result without the AI review, so you can see what the AI added |
| **Brier** | After you log a real test, how far the prediction was from what happened. 0 is perfect; lower is better |

For example, "P50 active 8.0%, P10–P90 5.4% – 12.6%" means that in the middle run, 8 of every 100 simulated customers were still active on day 30, and most runs ended between about 5 and 13.

#### Simulated, not real

> These are simulated customers following set rules, not real demand. The 14-day test with real people is what decides.

Every number above comes from simulated customers following rules we set by hand. Nobody real has seen your idea yet. The rules were not fitted to real launches, and on the 34-case [backtest](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) they did no better than chance. So whatever the action, the next step is the same: offer the idea to real people for 14 days (40, or more when the plan says so), then use **Log outcome** to compare what happened with the prediction.

#### The screen in more detail

- **Summary strip:** the action with its evidence label, the numbers above, the change since day 7, and the **If rates are off** range.
- **Main chart:** active share (using + paying) per day. The line is P50 and the band P10 to P90. The Y axis fits the visible data. **W** marks the word-of-mouth peak. Drag to zoom; the lower charts follow the same days.
- **Lower left:** **Net flow** (daily gains against losses, with a 5-day average) or **States** (how profiles split across the seven states).
- **Lower right:** **Impact** shows how many points of day-30 active share each driver accounts for, measured by turning it off on its own. The effects overlap, so they don't add up to P50. The **Hand-set** label on the header is a reminder that driver strengths are never measured. Each row has a sensitivity slider (0× to 2×) that re-runs locally. **Graph** shows Offer (and Change, when there is one) → driver → awareness, trial, activation, paid and retention. Edge width shows effect strength, blue helps and red hurts. Click a driver to adjust its sensitivity, and **Reset** puts every slider back to 1×. The graph button on the tool rail and **Show causal driver graph** in Ctrl K open it too. The **ⓘ** next to the pane title explains how to read either view; hover over it, or click or tap to keep it open.

<table align="center"><tr><td align="center">
<img src="views.png" alt="Cohort states and the causal driver graph" width="560" />
<br /><sub>How customers split across states, and the driver graph</sub>
</td></tr></table>

### 5. Read the plan

Every run gets a plain-language plan at the top of the Run Guide tab and the report, starting with **Your next step** (above). It covers what the result means, the two drivers that help most and the two that hurt most (each with a concrete fix), and one 14-day test built from your target users, workaround and price. The fixes and the way to offer the test depend on **Who pays**: a developer tool is told to make the first result take one command and to say what it can read, a small business to set it up for them on a call, an enterprise to run a pilot with one team. Consumer ideas are split in two. An in-person service (one with providers, a home or children trust risk, or offer text such as cleaning, tutoring or bookings) is told to deliver it by hand and offer a supervised first visit. Any other consumer idea is treated as an app: offer a clickable prototype, cut sign-up from the first use, and show reviews and a privacy note. The test size comes from your pass rule (see above), and the plan ends with its go and stop counts. If the go mark is still 1 or 2 at 400 people, or you typed small marks yourself, a yellow note says one person more or less would change the grade and how many people would make the go mark about 5 (up to 2,000).

The plan starts with **Your next step**: the decision in one sentence and why. Then come **This week and next**, the numbered steps with how long each takes, and **On day 14, count how many are still using it**, which says what each count means. Last is what helps and what holds it back, in words (big, some or small effect). The steps are:

1. Write a one-page offer with the price and one way to say yes (half a day).
2. Find the people. Where to look comes from your channel, or from the best channel the simulation tried when it does better than yours (1 to 3 days).
3. Fix the first problem before day 1. With no blocker worth naming, keep the offer the same for everyone instead.
4. Run the offer (days 1 to 14). A service you haven't built yet is delivered by you or by hired help standing in for it.
5. On day 14, count how many are still using it or paying. Count what people did (used it again, paid, booked or left a deposit), not what they said they would do.
6. Click **Log result** and enter the two numbers.

The driver points, why the test has this many people and where each mark comes from are under **Details**. Details also groups the drivers as the **four forces of switching** from jobs-to-be-done research: the push away from today's option (workaround gap, trigger events) and the pull of yours (core value, feature depth), against anxiety about trying yours (trust, price, onboarding, support) and habit with today's option (switching cost, competitor pressure). It says which side is stronger and names the biggest force holding people back. It only adds up the driver effects shown below it. The same sentence appears in the report. A **Go** also says to check the same people again at day 30: two weeks of use shows they kept going, not that it has become a habit.

**What would make this a go?** (the **Make it a go** tab in the Run Guide) answers in plain words: the bar to build (about 25 in 100 simulated customers still using it on day 30), where this run is, and the best single change of each kind, each tried on its own on the same seeds: a price from the price check, a way of reaching people, making switching easy, removing the trust worry, and aiming at people for whom the problem is urgent. Each line says how many in 100 it gives and the action it gives, for example "becomes “Build small”" or "still “Keep going”". A lower price also says how much less each customer brings. The change that is your plan's first fix is marked **In your plan**, and the note under the list says how many in 100 fully fixing it is worth. Under **Details** are the exact thresholds and the change-partway-through tool ([how it works](<../README.md#recommendation-rules>)).

When the server has an OpenAI key, **Get a second opinion** under **Audit** makes one AI call. It reads like an advisor's short note after checking the run. Before the call, the rules work out the checks behind it, so the AI words them instead of guessing:

- how many simulated customers pay, not only use it;
- which of your guessed answers (who pays, how often, how painful, how hard to switch) change the result, each tried on the same simulated customers;
- how often the action holds when the hand-set rates are redrawn;
- the price against what customers pay today;
- whether the suggested test is realistic for your buyers;
- whether the backtest covers this kind of idea.

The AI is told to write for a founder with no statistics background, without P50, seeds or points. The parts, in the order shown:

| Part | What it says |
| --- | --- |
| The bottom line | 2 or 3 sentences: how to read the number, the action and why the rules gave it, and the one thing that will decide more than this number |
| What the run tells you | 3 to 5 findings, most important first, each a short sentence followed by the numbers behind it |
| Reasons to trust it less | Up to 3 reasons specific to this idea, such as a backtest with no cases like it or a test size that doesn't fit business buyers |
| What I'd do | 3 to 6 steps for this week, with pass marks as counts of people. When the plan's test doesn't fit, it proposes a smaller one with its own Go, Fix and Stop counts |
| Risks the simulation can't see | Up to 3 risks with no input in the model, such as laws, app store and ad rules, age limits and safety. Marked as unverified, to check before relying on them |
| Details | The full summary in numbers, up to 3 changes to the idea the rules can't think of, up to 3 questions to answer before spending money, and the driver, segment or day each change comes from. The server drops changes that cite nothing in the run or repeat a test the plan already shows |

Any number that isn't in the run is flagged in red. The Run Guide's AI answers and the report's **Write it up with AI** use the same checks and the same style: the answer first, then the numbers behind it, in plain words. `npm run accuracy:audit` runs all three on five different ideas against the dev server and checks each one (see [audit-five.json](<../e2e/results/audit-five.json>) and [guide-summary-five.json](<../e2e/results/guide-summary-five.json>)). The audit is advice only: it never changes the simulated numbers, and it also appears in the report. A new run hides the old audit.

<table align="center"><tr><td align="center">
<img src="plan.png" alt="Plain-language plan" width="560" />
<br /><sub>The plan: your next step, this week's steps, what the day-14 count means, and what helps and hurts</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="make-it-a-go.png" alt="What would make HomeSwarm a go" width="400" />
<br /><sub>Make it a go: the best single change of each kind, for HomeSwarm</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="what-would-change.png" alt="What would change Keep going for HomeSwarm" width="400" />
<br /><sub>Under Details: the exact thresholds behind the action</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="audit.png" alt="AI audit of the HomeSwarm run" width="260" />
<br /><sub>The AI audit of the HomeSwarm run</sub>
</td></tr></table>

### 6. Dig in

- **Customers:** each customer group's day-30 range across seeds, with a "weakest" label only when ranges don't overlap. Below it are the simulated customers from seed 1, filtered to those who moved, ended active, stopped, or all. Click one to open their card:
  - what they did, first, in one or two plain sentences read straight from their moves, for example "Heard about it on day 3, started a trial on day 6 and stopped on day 9. On day 30: stopped." No AI is involved and there is nothing to ask;
  - a plain line about them ("Strong need for it, very price-sensitive, ...") and the five trait scores;
  - every move with its day, and the traits the rules weigh for that kind of move, for example "Rules weigh need 72, price sensitivity 81";
  - when two or more contacts pushed a move, the contacts who were active (or had stopped) the day before, as links. These are the same states the simulation counted. **Contacts** lists all six; a contact drawn twice shows ×2;
  - customers named in a report finding are tagged, such as *word of mouth* or *pulled out*.

<table align="center"><tr><td align="center">
<img src="customers.png" alt="Customers tab with a customer card open" width="560" />
<br /><sub>The Customers tab with P-002’s card: what they did, why each move happened and the contacts behind it</sub>
</td></tr></table>


- **What if from day N:** in the Run Guide, under **Make it a go**, then **Details**. Pick a new price or channel and a day (0, 7, 14 or 21), then **Try**. The run's seeds are run again with the change switched on after that day, so days before it are identical and the difference comes from the change, not luck. It shows day-30 active with the change, the per-seed difference as a median and range, whether every seed moved the same way, a dashed line on the chart, and which seed-1 customers ended differently (click one to open their card). It never changes the shown result. **Run with ... from day 0** changes your input and runs in full, so you can publish and compare it.

<table align="center"><tr><td align="center">
<img src="what-if.png" alt="What if from day 14 for HomeSwarm" width="560" />
<br /><sub>What if from day 14: the same first 14 days, then one change, shown as the dashed line</sub>
</td></tr></table>

- **Assumptions:** at the top, **Which assumptions matter most** ranks the 9 hand-set daily rates for this run. Each rate is moved on its own about ×1.5 lower and higher, and the row shows day-30 active at each end. **High** means it moves day-30 active by 5 points or more, or by 2 or more and changes the action. **Medium** means 2 points or more, or a change of action from a smaller move, which only says the result sits on a threshold. Each row says what the rate rests on and gives the cheapest real test for it, for example "give 10 people the first version and count how many use it again in their second week". Above the list, **What to test first** picks up to three of the high and medium rates in order: how far each moves day-30 active for each day its test takes, counted double when it can change the action. A one-day test that moves the result 3 points comes before a month-long one that moves it 8. Each line says why and how long the test takes. Under the register, **Check combinations** moves all 9 rates together along 6 random paths inside the same margin (Morris screening, 60 runs, a few seconds). It shows each rate's typical effect, how much that varies with the other rates, and how often the action holds across every setting tried. A rate marked **depends on others** matters more or less depending on where the other rates are, so testing it alone may not settle the call. The check changes nothing about the run, and running the idea again clears it. Below that is every number the simulation uses, tagged **assumption**, **your input**, **AI** or **measured**.
- **Run Guide:** a chat limited to this run. AI answers list the days, groups, drivers and profiles they rely on, and the server keeps only references that exist in the run. Any number in an answer that isn't in the run's data is flagged in red. Profile questions such as "P-014" are answered by exact lookup, with no AI call.
- **Market evidence:** **Find market evidence** first makes one small AI call that names the offer and today's alternative in a few plain words (for example "invoice reminder software" and "manual email reminders"), then runs three searches with them: what people pay, what they complain about, and the problems with today's option. If that call fails, a fixed rule cuts the words from your offer text instead. A search the provider rate-limits is retried twice after a short wait. If nothing useful comes back, the box shows what was searched for. Each fact quotes its source, is marked as supporting or contradicting the idea, and may suggest an input change you can **Use**, **Ignore** or **Undo**. Nothing changes until you click Use.
- **Interview notes:** under the evidence, **Or paste your own interview notes** takes what possible customers told you, from calls or support tickets (up to 20,000 characters). The point is to replace a guess with what a real person said: "she pays $60 a month today" can set what customers pay now in one click. **Find facts in my notes** makes one AI call, with no web search. Emails, phone numbers and card-like numbers are removed first, and notes that try to instruct the AI are refused. Each fact must quote your notes word for word, is tagged **Interview**, and uses the same Use, Ignore and Undo. Reading notes again replaces only the interview facts; searching the web again replaces only the web facts. Your notes are not saved.

<table align="center"><tr><td align="center">
<img src="interview-notes.png" alt="Facts read from interview notes" width="280" />
<br /><sub>Facts from three pasted calls, each quoting the notes word for word. Nothing changes until you click Use</sub>
</td></tr></table>

- **Ctrl K** (or Cmd K) opens a command list for every main action.

<table align="center"><tr><td align="center">
<img src="risk-register.png" alt="Risk register for HomeSwarm" width="380" />
<br /><sub>Which assumptions matter most, for HomeSwarm: "Tries it" and "Hears about it" each move day-30 active by 5 points or more</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="market-evidence.png" alt="Market evidence panel" width="280" />
<br /><sub>Market evidence, each fact with its quoted source</sub>
</td></tr></table>

### 7. Start the test, log the result, report

1. **Start test** (top right) shows the test in one card: how many people, how many days, what to count and the Go, Fix and Stop marks. Clicking **Start test** in the card saves the run with its prediction and marks before you see any result, so neither can be changed to fit what happens. It also fixes one early check-in day, day 7. Nothing is saved until you click it.

   <table align="center"><tr><td align="center">
   <img src="start-test.png" alt="Start your test: the test and its marks" width="300" />
   <br /><sub>Start your test: 40 people for 14 days, with the marks saved when you click Start test</sub>
   </td></tr></table>
2. Run the test from the plan. [First real test](<first-real-test.md>) is a printable checklist and tracking sheet for it.
3. **Log result** (the same button, once the test has started) asks four questions, in order:
   1. **Which day of the test is this count for?** Filled in with today's day, counted from Start test. You can log on any day. The last day (14) is your result and gets the grade. Day 7 is the check-in. Any other day is a **daily count**: it is drawn on **How the test is going** against what the model expected by that day, and is never graded or scored, because acting on a daily look would let luck decide. Logging the same day again replaces that day's count.
   2. **How many people have you offered it to so far?** Everyone you offered it to, including people who never replied. Filled in from the plan.
   3. **How many of them are still using it or paying on that day?** People who used it again, paid, booked or left a deposit.
   4. **How do you know?**
      - **I counted what they did** is graded and scored.
      - **They said they would** (a yes in a survey, interview or sign-up form) is kept but never scored, because people who say they will use or pay often don't. The dialog suggests asking for a booking, a deposit or a second use next time.
      - **It's a rough guess** is kept for your notes, not scored.
   Who you tried it with, the offer and the price are filled in from your idea; change them under **Change details**. They label the result and don't change the grade. If you tried it with more or fewer people than planned, the dialog shows the marks for your number. An optional **price survey** takes four prices per person (too cheap to trust, a bargain, expensive but worth considering, too expensive); with 5 or more answers it shows the acceptable range people stated.

   After **Save result**, the grade shows large, **Go**, **Fix** or **Stop**, with one sentence on where the count sits against your marks. When the result is within luck of a mark (its 80% interval crosses it), it says **too close to call**, with roughly how many people a test would need to settle it. It also says how likely it is that the real rate clears the go mark, from that count alone: for example, 5 of 40 against a go mark of 6 is a Fix, yet about 35 in 100 that the real rate is at or above the go mark. It uses only the count, not the model, so the model's guess cannot make a result look surer than it is. The chance of being below the stop mark is added when it is 10 in 100 or more. Log as many tests per run as you like.

   If you log a real count before its day has passed since you started (for example a day-14 count 3 days after starting), the dialog warns "You started this test 3 days ago" and the button changes to **Save anyway**. A result saved anyway is still graded and scored, and is marked **logged on day N** in the results list, the report and the `loggedOnDay` column of the results CSV. Guesses and "said they would" counts skip the check.

   **Day-7 check-in.** A real count logged for day 7 is a check-in, not a test: it is never graded, scored or used for the correction. From day 7 the dialog fills in day 7 for you. If the count alone gives over 95 in 100 that the real rate is at or above the go mark, it says "You can stop the test early and treat it as Go". Otherwise it says "not clear yet" and to keep going to day 14. A low count on day 7 never ends the test, because some people haven't started yet. The results list marks it **check-in: can stop, Go** or **check-in: keep going**, and the report says it was an early check-in. Runs saved before check-ins existed have none, so a day-7 result on them is graded as before.

   Under each result, **Your decision** records what you did next: **Continue**, **Change something** or **Stop**, with an optional one-line reason. The option the grade points to is marked. The decision never changes the score. It is kept so that, over time, you can see whether following the grade led to better results.

   **More** holds the rest: **Results over time** (with two or more results, oldest first: a dot for the real rate, a grey bar for its 80% range from the number of people tested, and a blue line for what the run predicted; guesses are faded), how close the predictions have been (Brier score, log loss, how often the real result fell inside the predicted range, and how far off it was on average), and backup.
   <table align="center"><tr><td align="center">
   <img src="results-over-time.png" alt="Results over time for two logged tests" width="400" />
   <br /><sub>Two logged tests: the real rate with its range, against the prediction</sub>
   </td></tr></table>

4. From the **first real test**, **Re-run with this correction** shifts the trial-to-use rate toward your results. The factor is (people converted + 4) ÷ (people the model expected + 4), summed over your tests, so one small test moves the model part of the way and more tests move it further (limited to 0.25× to 4×). Each test is compared with the prediction at its own price and inputs, so tests at an earlier price still count after you change it. It creates a new run, and the original prediction stays as it was. Starting a test gives an idea an experiment ID that it keeps if you rename it.
   <table align="center"><tr><td align="center">
   <img src="log-outcome.png" alt="Log a result, with a recorded decision" width="300" />
   <br /><sub>Logging 9 of 120 for HomeSwarm: a Fix, with the decision recorded</sub>
   </td></tr></table>
5. **Back up runs** (JSON) and **Results as CSV**, under **More** in Log result, protect your results. Runs live only in this browser. **Restore** merges a backup without deleting anything; it is also in the Start test card, so a new browser can restore before saving anything. After you start a test or restore, the app asks the browser to keep its storage when disk space runs low. Browsers may say no, and clearing browser data still deletes everything, so keep the backup file.
6. **Compare runs**, in the saved-runs menu or the command palette (Ctrl K), shows two saved runs side by side. It lists only the inputs that differ (price, channel, correction, mode and so on), then the action, the day-30 P50, P10 and P90, each customer group's day-30 share and the five driver contributions that moved most. It opens on the run in view and the run it came from, such as a corrected re-run and its original. The earlier run is always Run A, and changes under half a point show as no change.

   <table align="center"><tr><td align="center">
   <img src="compare.png" alt="Compare runs: HomeSwarm at $300 and $199 a month" width="480" />
   <br /><sub>HomeSwarm at $300/month (Run A) against $199/month (Run B)</sub>
   </td></tr></table>

7. **Export PDF** opens the report, in two parts. The first part is plain and fits a page or two: **Your next step** (the action's name and the decision in one sentence), about how many in 100 simulated customers are still using it after 30 days, how far to trust it, your real results and what to do now (once you have logged any), the plan's steps and what the day-14 count means, an optional AI write-up, a warning when you ticked a regulated product, what would make it a go, and the AI second opinion if you asked for one. **For the technical reader** starts on a new printed page: the P50, range and run settings, what happened in numbers (where the simulated customers ended up on day 30, the strongest pull each way, which customer group responded best and least, what would change the call, how often the action holds when the hand-set rates are off, and what moved since the last run of this idea), where the plan's numbers come from, the exact thresholds, and everything listed below. A line under the title gives the date and run ID and says whether the prediction was published before the test. Fixed rules write the summary lines from the run and your saved runs, so they are the same every time and work without AI. **Write it up with AI** (when the server has a key) makes one call that rewrites those same lines into a headline, two or three sentences and the top steps. It works with no real tests logged: it then leads with what the simulation found and ends by saying the customers are simulated and the numbers are a bar to beat, not a forecast. The AI gets only those lines plus your first-users and offer text, which it may use only to word the steps for your product. It never sees the run, and any number it writes that isn't in the lines is flagged. The technical part then lists more tests, the chart with a key for its markers, what each driver adds (the full list; it scrolls on screen), example customer paths, patterns in the run, evidence, real outcomes, the high and medium rows of the risk register, and the assumptions table. Each pattern that points at a day has a **See day N** link, which returns to the workbench with the chart zoomed around that day.

### On phones and tablets

| Screen width | Layout |
| --- | --- |
| 1280px and up | Tool rail, charts and side panel side by side. Drag the panel's left edge to resize it, and the line under the adoption chart to share height with the charts below (arrow keys work on both; double-click resets). The layout switch in the top bar, or Ctrl+Alt+1/2/3, shows charts and panel, charts only or panel only. Sizes are kept in this browser. |
| 1024 to 1279px | Same, with the chart view controls above the chart. |
| Under 1024px | Two tabs: **Results** and **Idea, data & guide**. Charts stack. |

<table align="center"><tr><td align="center">
<img src="layout-charts.png" alt="Charts-only layout" width="560" />
<br /><sub>Charts-only layout</sub>
</td></tr></table>

<table align="center"><tr>
<td align="center"><img src="mobile-results.png" alt="Results on a phone" width="200" /><br /><sub>Results</sub></td>
<td align="center"><img src="mobile-panel.png" alt="Idea and data on a phone" width="200" /><br /><sub>Idea, data &amp; guide</sub></td>
</tr></table>

## Example run: HomeSwarm

The main browser test ([flows.mjs](<../e2e/flows.mjs>)) plays this run end to end.

| Field | Value |
| --- | --- |
| Idea name | HomeSwarm |
| Target first users | Busy dual-income households in San Francisco apartments and houses who outsource cleaning and small chores |
| Core offer | Book home-service robots like booking a ride: a self-driving van brings a swarm of robots from a nearby depot to clean, do laundry and handle small fixes, on a monthly subscription |
| Current workaround | Hiring house cleaners and handymen through Handy, TaskRabbit, Thumbtack or word of mouth |
| Launch region | San Francisco, California, USA |
| Market inputs | Consumer, weekly, trust risk ticked (robots enter the home), they pay $300/month today |

**Price check** (from $199):

| $/month | Paying on day 30 | Revenue / 1,000 people / month |
| --- | --- | --- |
| 75 | 13.0% | $9,750 |
| 150 | 13.0% | $19,500 |
| 199 | 10.0% | $19,900 |
| 225 | 9.0% | $20,250 |
| **300** | **7.0%** | **$21,000** |
| 450 | 4.0% | $18,000 |
| 600 | 3.0% | $18,000 |
| 1,200 | 1.0% | $12,000 |

Revenue is almost flat from $150 to $300, so that range is worth testing for real. The run continues at $300.

<table align="center"><tr><td align="center">
<img src="price-check.png" alt="Price check" width="560" />
<br /><sub>Check 7 prices for HomeSwarm</sub>
</td></tr></table>

| Step | Result |
| --- | --- |
| Baseline run | **Keep going**, P50 19.0% active by day 30, P10 to P90 18.4% to 22.2%, still climbing |
| Biggest help / drag | Workaround Gap +11.6 pts / Onboarding Friction −6.4 pts, Switching Cost −5.8 pts |
| AI-Assisted run (4 calls, live) | Varies by run. One live run gave Keep going, P50 15.0% against the 19.0% baseline (AI −4.0 pts) |
| Your next step | "Don't build more and don't change the idea yet. First find out whether people will pay $300/month." |
| Plan | Test 60 households for 14 days at $300/month. Find them through people you know, then fix how hard it is to get started (cut the first use to one step) before day 1. Go at 6 or more, stop below 3 |
| AI audit (1 call, live) | First risk: "Check California and San Francisco requirements for operating self-driving vans and robots on public streets and sidewalks." First question: which household tasks the robots can do safely in real San Francisco homes. First action: a one-page task menu showing which chores the service can and cannot handle |
| Logged outcome | 9 of 120 by day 14: 7.5% observed against 9.5% predicted. Graded **FIX**, Brier 0.070 |

<table align="center"><tr><td align="center">
<img src="report.png" alt="HomeSwarm decision report" width="560" />
<br /><sub>The decision report for HomeSwarm</sub>
</td></tr></table>

## Second example: SmokeCircle

A free social app for adult smokers and vapers in Metro Manila: profiles, a map of smoking-friendly spots and meetups, paid for by cigar and vape brand ads and an in-app shop. Market inputs: consumer, free with ₱10 of ad revenue per user, weekly, mild pain, easy to switch, reached through communities, health and personal data as trust risks, and **Tobacco or vapes** ticked under regulated products.

| Step | Result |
| --- | --- |
| Baseline run | **Keep going**, P50 20.0%, P10 to P90 15.2% to 22.0% |
| Biggest help / drag | Workaround Gap +9.0 pts / Onboarding Friction −6.4 pts |
| AI-Assisted run | P50 19.0% (AI −1.0 pt). One group lowered trying because free Facebook groups and Google Maps already cover the need |
| AI audit | First risk: Philippine tobacco and vape rules for the brand ads and shop. Second: app store rules on tobacco and vape sales. First question: can the shop and brand ads comply with both |
| Report | A yellow box: "Regulated: Tobacco or vapes", saying the numbers don't include legal, app store or advertising limits |

The simulation alone rates this a middling social app. The audit is what shows that the business model may not be allowed at all, which is why it exists.
