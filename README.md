# CrucibleFish

CrucibleFish is a local tool for exploring a product idea. It runs a group of example customers created by a computer through a 30-day practice scenario and records what happens. Use the results to plan what to test with real people; they do not predict sales.

## Run it locally

**Requirements:** Node.js 20 or newer. You do not need an API key to try the examples or start a free simple run.

```bash
git clone https://github.com/alexisvalentino/CrucibleFish.git
cd CrucibleFish
npm run dev
```

If this is a fresh checkout, run `npm install` before starting the app. The development command builds the local React chart bundle before it starts the server; no chart files are loaded from a third-party CDN.

Open the URL printed in the terminal. By default it is **http://localhost:4740**. If that port is busy, the app chooses another nearby port and prints its address. Stop it with **Ctrl+C**.

The app opens with two worked examples, PawsMatch and Tallyline. Choose one under **Saved runs**, or select **New idea** to try your own.

## What you can do

1. **Try an idea** — enter its name, who might use it first, and what it does. Add how they solve the problem today so the report can compare your idea with their current option. A website or notes are optional.
2. **Add what you know** — optionally list what you offer now and what you might change. You can also add numbers you collected yourself.
3. **Choose a run** — the simple run is free and uses basic rules. The AI-assisted run needs a key from an AI service and may cost money. The screen shows an estimate and a limit before it starts.
4. **Explore customers** — follow the 30-day journey, see who is using or paying for the idea, and open a customer to see what happened.
5. **Check public information** — look for related app listings, public discussions, and article activity, or load a saved example. Open the original source when a link is available.
6. **See what happened** — review patterns from the run and open the updates behind them. Ask the run guide to explain a day, group, or customer.
7. **Try a change** — continue from a day with one change, repeat the simple run, and compare the results.
8. **Read or save a report** — start with a clear direction such as **WAIT BEFORE PIVOT**, then see what to keep testing, check first, prototype, or avoid cutting yet. Each recommendation includes what to do with real customers and what result to look for. The same summary can be printed as a PDF.

The free and AI-assisted runs use general example customers; research and public information do not change their starting groups. The current-workaround answer guides the suggested real-customer check, but does not change customer choices in the free run. In an AI-assisted run, it is sent to your chosen AI service to help it consider what customers use today. A third option can use an anonymous summary of your own customer data to set the starting status and activity mix. Every customer shown in the simulation is still a fictional profile, and what happens next is simulated. The report's direction is a firm recommendation for the next test, not a verdict that the business will succeed or fail. These results are not customer research, a sales forecast, verified market sizing, or evidence of investor interest. Use them to plan real tests.

### Public information

The source panel can check app listings, public discussions, and Wikimedia article page views. It may find no close match for a product or audience; an empty result is better than treating an unrelated result as evidence. An additional AI web search is optional, must be turned on, and needs an OpenAI connection. It is a separate provider request and may cost money. Source links let you check the original material. Public information adds context to the report; it does not change the computer-made customers or prove demand.

### Run size and reports

The current form starts a free run with 100 computer-made customer profiles over 30 days, using simple rules and no AI requests. The AI-assisted form uses the same default scenario and shows an estimate and a limit of no more than 100 AI requests before it starts; your provider sets the price. The customer-data option also starts 100 fictional profiles over 30 days, using simple rules and no AI requests. These figures describe the scenario size; using more profiles or days does not make the results more accurate.

The report is built from the saved run. **Save as PDF** opens the browser’s print flow with a short decision summary and next steps; the full customer-group and day-by-day tables remain in the report page.

### Use your own customer data

Choose **Use existing customer data** and download the example JSON file. Use one row per customer with a required `status` (`unaware`, `heard`, `trying`, `using`, `paying`, `stopped`, or `left`). Broad `ageBand`, `region`, and `activeDaysLast30` are optional. The file accepts 10–10,000 rows and must be smaller than 1 MB; groups smaller than five people are combined as **Other**.

If you know which current features each person used, add `featuresUsed` as a list of exact feature names. Leave it out when unknown; `[]` means the person used none of those features. The report shows counts only when at least five records are in both groups. This is observed use, not satisfaction or proof that a feature caused an outcome.

The browser reduces rows to grouped counts before the run starts. Names, IDs, contact details, messages, and extra fields are rejected. Only grouped counts and simulated profiles are saved with the run on this computer; the original rows are not kept or sent to an AI provider. Customer status and recent activity shape the starting profiles; age and region label groups only. Feature-use counts appear separately and do not change simulated behavior. The simulator does not replay actual people or learn local buying habits from demographics.

## Using an AI service (optional)

Open **AI settings** in the new idea form only if you choose the AI-assisted run. Add a key from your AI service; the free simple run does not need one. The key is sent to the local app and used to contact that service. It is not saved in run files. The app shows an estimated number of requests and a maximum of 100; the service may charge for them.

Leave the model name and custom service URL alone unless your AI service asks you to change them. Actual cost and response time depend on the service and model.

## Open source and contributions

CrucibleFish source code is available under the [MIT License](LICENSE). You may use, fork, edit, and redistribute it, including for commercial use, as long as you keep the copyright and license notice. You do not have to publish your modifications or send them upstream. Contributions are welcome — open an issue or pull request with a change you would like included.

The bundled Montserrat font files are separately licensed under the SIL Open Font License 1.1; see [app/public/fonts/OFL.txt](app/public/fonts/OFL.txt). The project’s MIT license does not replace the font license.

## Why I built this

I run a network of builders, and we catch ourselves reaching for AI too often. It is easy to generate a confident-looking plan and mistake it for real understanding. I wanted a place to explore an idea before anyone spends weeks building it: a group of example customers with different habits and budgets, a day-by-day view, and optional changes to compare when useful.

The open-source [MiroFish project](https://github.com/666ghj/MiroFish) helped inspire the idea of building a world from source material, giving its agents different perspectives, and observing how they interact. CrucibleFish applies that approach to startup and customer scenarios. The number of simulated customers describes the size of a scenario; it does not, by itself, show that those customers represent a real market or that the result is accurate.

The practice run is a starting point for sharper questions, not a substitute for customer conversations. Add your own research notes for context. The tool suggests; you decide.

## Research goal

CrucibleFish is developing from a scenario tool into an empirical study of whether evidence-grounded customer simulations can help founders make better decisions. The long-term goal is to estimate a specific customer outcome for a defined audience, product or offer, and time window—for example, whether people in a particular group try a product within seven days.

This is a research goal, not a result we have established. Current runs use computer-created customers and assumptions. They can suggest questions and real-world tests; they are not validated forecasts of what actual customers will do.

### How we plan to test it

1. **Define the question precisely.** Say who the prediction concerns, what they were offered, what counts as an outcome, and when it should happen. Keep missing observations separate from “no.”
2. **Use real observations responsibly.** Collect only data people have agreed to provide, record where it came from, and keep it separate from synthetic choices, founder estimates, and public-market signals.
3. **Start with simple comparisons.** Compare the simulation with a basic rate or small statistical model. Save each prediction before the outcome is known, then test it on later customer groups that were not used to build it.
4. **Report how well it did.** Include the number of observations, time period, uncertainty, probability accuracy, and errors across important customer groups. If evidence is thin or unlike past data, show that limitation or do not make a prediction.
5. **Test changes carefully.** A prediction is not proof that a feature, price, or message caused an outcome. Use randomized tests or a sound comparison group when estimating the effect of a change.
6. **Use neural models only if they earn their place.** Compare them with the simpler models on future data. Keep one only if it improves accuracy and decision quality; otherwise, use the simpler approach.

The near-term work is to make assumptions and sources visible, define measurable outcomes, and build a record of predictions that can be checked against later results. The longer-term work is to learn which methods are useful for which customer groups, and when the evidence is too weak to recommend a decision. See the [customer prediction roadmap](docs/customer-prediction-roadmap.md) for the detailed plan.

## Verify

```bash
npm test       # mocked providers, no paid calls
npm run check  # syntax check across all JavaScript modules
```

The suite uses mocked providers and does not contact the network. Live provider quality, cost, and response time have not been verified.

## Project layout

```text
app/
  lib/          Simulation engine, local storage, public-source search, and AI provider connection
  public/       Workbench, report, React chart bundle, styles, icons, and fonts
  scripts/      Chart build, tests, and syntax-check suites
  server.mjs    Local HTTP, SSE progress, run persistence, static files
data/runs/      Saved simulation runs
types/          TypeScript declarations for the shared data model
qa/             Historical browser evidence and QA reports
ROADMAP.md      Experimentation direction and phased plan
PRODUCT.md      Product truth and constraints
DESIGN.md       Design-system record
docs/customer-prediction-roadmap.md  Research plan for evidence, evaluation, and future prediction models
```

## Provider boundary

Simple runs stay on this computer. The AI-assisted run sends requests from the local app to the AI service you configure. Automated tests use mocked providers; live provider access, billing, and response quality still need to be checked with your own service.
