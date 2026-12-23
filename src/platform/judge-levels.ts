// YIC pitch rubric, indexed by criterion and score.
export const judgeLevels: Record<string, Record<number, string>> = {
  "understanding": {
    "4": "Identifies the affected people, place and a cause the team can act on. A key figure has a source, location, time period and denominator where relevant. The team distinguishes findings from assumptions and explains how evidence changed or confirmed its starting view.",
    "3": "Traces a specific problem to a plausible cause and supports it with sources. One detail needed to interpret the evidence is missing, such as the denominator behind a percentage.",
    "2": "Describes a local symptom and who experiences it. The link to the proposed cause rests on an assumption the team has yet to check.",
    "1": "Names a broad need or describes the problem as the absence of its product. The panel cannot tell who experiences the problem or why it occurs."
  },
  "impact": {
    "4": "Names the people who would benefit, the change they would experience and how to measure it. Explains whom the idea could miss or harm and how that changed the design. Any reach estimate fits the proposed delivery channel.",
    "3": "Names who benefits, the change they should see and how to measure it. The plan to reach or monitor a group at risk of missing out is incomplete.",
    "2": "Names a beneficiary and a plausible change. The proposed measure is missing or only tracks activity, such as the number of alerts sent.",
    "1": "Promises a benefit or quotes a reach figure without explaining what would change for an affected person."
  },
  "responsible_ai": {
    "4": "Explains the task given to AI, why it suited the task, and how a particular output was checked and used, revised or discarded. Identifies the data involved, who could be harmed by an error and a decision people retain. Explains the limit of the tool.",
    "3": "Describes a specific check and its result. Identifies a relevant risk and a human decision, but leaves one safeguard or tool limitation unexplained.",
    "2": "Names a task and a risk or checking step. Gives too little detail to tell what was checked or what the team did with the result.",
    "1": "Reports using AI but offers only a general assurance about its accuracy or safety."
  },
  "feasibility": {
    "4": "Defines a first version, who runs and funds it, and a rough annual cost with prices or calculations. Shows how a local constraint or likely failure changed the design.",
    "3": "Gives a workable first version, an owner and a cost basis. Addresses a local constraint. One operating detail, such as a recurring cost, still needs checking.",
    "2": "Names some costs or a launch owner. A critical dependency, such as reliable phone signal or an operator after launch, remains unresolved.",
    "1": "Describes what the idea could do with little evidence about who could run it, what it costs or what the community can use."
  },
  "communication": {
    "4": "Introduces an affected person in the first 30 seconds. Connects each main claim to evidence, finishes within eight minutes and answers questions directly. Members can explain their own contributions. If a demo fails, the fallback keeps the explanation clear.",
    "3": "The panel can follow the argument and identify its evidence. One part takes extra explanation, for example when several claims share a slide and their sources are hard to match.",
    "2": "The main idea comes through, but the panel needs follow-up questions to connect several claims to the evidence or understand how the project works.",
    "1": "After questions, the panel still struggles to explain the proposal from the presentation."
  }
};
