import {readFileSync} from "node:fs";
import {PAGE_RHYTHM,rhythmProgress,wheelReadingProgress,explorationGain,wheelRadius,WHEEL_STEP_DEGREES,galleryTravelBudget} from '../src/landing/page-rhythm';
import {heroWheelFrame,possibilityLayout,possibilityPosition} from '../src/landing/possibility-wheel';
import {galleryKineticFrame,GALLERY_TYPE_ROWS} from '../src/landing/gallery-kinetic';
import {IntroPlayback,INTRO_DURATION,revealGeometry,introFrame,posterIdentityTransform,posterIdentityKeyframes} from "../src/landing/scroll";
import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./database";
import { parseCSV, toCSV, pacificInput, pacificISO } from "../src/platform/csv";
import { safeDestination } from "../src/platform/types";
const E = "20260000-0000-0000-0000-000000000001",
  T1 = "20260000-0000-0000-0000-000000000011",
  T2 = "20260000-0000-0000-0000-000000000012";
const people = [
  ["org", "organizer"],
  ["student", "student"],
  ["teammate", "student"],
  ["other", "student"],
  ["advisor", "advisor"],
  ["advisor2", "advisor"],
  ["advisor3", "advisor"],
  ["judge", "judge"],
  ["judge2", "judge"],
];
const ids = Object.fromEntries(
  people.map(([name], i) => [
    name,
    `20260000-0000-0000-0001-${String(i + 1).padStart(12, "0")}`,
  ]),
);
const content = {
  title: "FloodGuard",
  description: "A team prototype.",
  demo_url: "https://example.com/demo",
  presentation_url: "https://example.com/slides",
  artifact_id: null,
};
const perfect = {
    understanding: 4,
    impact: 4,
    responsible_ai: 4,
    feasibility: 4,
    communication: 4,
  },
  evidence = Object.fromEntries(
    Object.keys(perfect).map((k) => [k, "Specific observed evidence."]),
  );
function value(result: any) {
  return Object.values(result.rows[0])[0] as any;
}
test("production SQL: access, submissions, rotations, scoring, imports and results", async () => {
  const db = await database();
  try {
    for (const [name, role] of people) {
      await db.query("insert into auth.users values($1,$2,now())", [
        ids[name],
        `${name}@example.com`,
      ]);
      await db.query("insert into auth.identities values($1,'google')", [
        ids[name],
      ]);
      await db.query(
        "insert into public.roster(event_id,email,name,roles) values($1,$2,$3,$4)",
        [E, `${name}@example.com`, name, [role]],
      );
    }
    await db.query(
      "insert into public.teams(id,event_id,name,presentation_order) values($1,$3,'Team 1',1),($2,$3,'Team 2',2)",
      [T1, T2, E],
    );
    for (const [email, t] of [
      ["student", T1],
      ["teammate", T1],
      ["other", T2],
    ])
      await db.query("insert into public.memberships values($1,$2,$3)", [
        E,
        email + "@example.com",
        t,
      ]);
    const login = async (name: string) => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        ids[name] || "",
      ]);
      await db.exec("set role authenticated");
    };
    const call = async (name: string, args: unknown[]) =>
      value(
        await db.query(
          `select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")})`,
          args,
        ),
      );
    ids.newcomer="20260000-0000-0000-0001-000000000099";
    await db.query("insert into auth.users values($1,'new@example.com',now(),$2)",[ids.newcomer,{full_name:"New Student"}]);
    await db.query("insert into auth.identities values($1,'google')",[ids.newcomer]);
    await login("newcomer");
    await call("request_team",[]);
    await call("request_team",[]);
    await assert.rejects(call("workspace",[E,"student"]),/denied/);
    const approve=()=>call("approve_student",[E,"new@example.com",T2]);
    await assert.rejects(approve(),/Refresh/);
    await login("org");
    assert.deepEqual((await call("workspace",[E,"organizer"])).pending,[{email:"new@example.com",name:"New Student"}]);
    await approve();
    await assert.rejects(approve(),/Refresh/);
    await login("newcomer");
    assert.equal((await call("workspace",[E,"student"])).teams[0].id,T2);
    await login("student");
    assert.equal((await db.query("select * from teams")).rows.length, 1);
    const w = await call("workspace", [E, "student"]);
    assert.equal(w.teams[0].id, T1);
    assert.equal(w.reviews.length, 0);
    await assert.rejects(
      call("organizer_action", [E, "settings", {}]),
      /Organizer access/,
    );
    await assert.rejects(
      db.query("update public.projects set version=999"),
      /permission denied/,
    );
    await assert.rejects(
      call("save_project", [E, T2, 0, content]),
      /Team access/,
    );
    await assert.rejects(
      call("save_project", [E, T1, 0, content, true]),
      /not opened/,
    );
    const draft = await call("save_project", [E, T1, 0, content]);
    assert.equal(draft.project.version, 1);
    await assert.rejects(
      call("save_project", [E, T1, null, content]),
      /Another teammate/,
    );
    await login("teammate");
    await assert.rejects(
      call("save_project", [E, T1, 0, content]),
      /Another teammate/,
    );
    await login("org");
    await call("organizer_action", [E, "roster", {
      email: "org@example.com", name: "org", roles: ["organizer", "judge"], active: true,
    }]);
    assert.deepEqual((await call("workspace", [E, "organizer"])).roster.find((r: any) => r.email === "org@example.com").roles, ["organizer", "judge"]);
    await assert.rejects(call("organizer_action", [E, "roster", {
      email: "org@example.com", name: "org", roles: ["judge"], active: true,
    }]), /cannot remove your own organizer access/);
    await assert.rejects(call("organizer_action", [E, "roster", {
      email: "org@example.com", name: "org", roles: ["organizer"], active: false,
    }]), /cannot remove your own organizer access/);
    await call("organizer_action", [E, "roster", {
      email: "org@example.com", name: "org", roles: ["organizer"], active: true,
    }]);
    // Fresh team setup and correction using the same RPCs as the organizer UI.
    const created = await call("organizer_action", [E, "team", {name: "Temporary team", presentation_order: 3}]);
    await call("organizer_action", [E, "team", {id: created.id, name: "Renamed team", presentation_order: 4}]);
    assert.equal((await db.query("select name from teams where id=$1", [created.id])).rows[0].name, "Renamed team");
    const member = {email: "new@example.com", name: "New student", roles: ["student"], active: true};
    await call("organizer_action", [E,"roster", {...member, team_id: created.id}]);
    await call("organizer_action", [E,"roster", {...member, team_id: T2}]);
    assert.equal((await db.query("select team_id from memberships where email=$1", [member.email])).rows[0].team_id, T2);
    await call("organizer_action", [E,"roster", {...member, active: false}]);
    await call("organizer_action", [E,"roster", {...member, team_id: created.id}]);
    for (const advisor_email of ["advisor@example.com", "advisor2@example.com", ""]) {
      await call("organizer_action", [E,"assignment", {team_id: created.id, checkpoint: 1, advisor_email}]);
      const rows = (await db.query("select advisor_email from advisor_assignments where team_id=$1", [created.id])).rows;
      assert.deepEqual(rows.map((r: any) => r.advisor_email), advisor_email ? [advisor_email] : []);
    }
    // Remove temporary fixtures before the existing scoring/result rehearsal.
    await db.exec("reset role");
    await db.query("delete from memberships where email=$1", [member.email]);
    await db.query("delete from roster where email=$1", [member.email]);
    await db.query("delete from teams where id=$1", [created.id]);
    await login("org");
    await call("organizer_action", [
      E,
      "settings",
      {
        submissions_open: true,
        submission_deadline: null,
      },
    ]);
    await call("organizer_action", [
      E,
      "roster",
      {
        email: "imported@example.com",
        name: "Imported student",
        roles: ["student"],
        team_id: T1,
      },
    ]);
    await call("organizer_action", [
      E,
      "assignment",
      { team_id: T1, checkpoint: 1, advisor_email: "advisor@example.com" },
    ]);
    await call("organizer_action", [E, "settings", { scoring_locked: false }]);
    await login("student");
    const submitted = await call("save_project", [E, T1, 1, content, true]);
    assert.equal(submitted.submission.number, 1);
    await call("save_project", [
      E,
      T1,
      2,
      { ...content, title: "Draft changes" },
    ]);
    assert.equal(
      (await db.query("select content from submissions")).rows[0].content.title,
      "FloodGuard",
    );
    await login("advisor2");
    await assert.rejects(
      call("save_checkpoint", [E, T1, 1, 2, "Observation"]),
      /not assigned/,
    );
    await login("advisor");
    const assessment = await call("save_checkpoint", [
      E,
      T1,
      1,
      1,
      "Needs attention",
    ]);
    assert.equal(assessment.score, 1);
    await assert.rejects(
      call("save_checkpoint", [E, T1, 1, 5, "Invalid", 1]),
      /Choose a level from 1 to 4/,
    );
    await login("org");
    await call("organizer_action", [
      E,
      "assignment",
      { team_id: T1, checkpoint: 1, advisor_email: "advisor2@example.com" },
    ]);
    await login("advisor");
    await assert.rejects(
      call("save_checkpoint", [E, T1, 1, 1, "Old advisor", 1]),
      /not assigned/,
    );
    await login("advisor2");
    await call("save_checkpoint", [
      E,
      T1,
      1,
      4,
      "Independent after reassignment",
      0,
    ]);
    await login("org");
    for (let cp = 2; cp <= 5; cp++)
      await call("save_checkpoint", [
        E,
        T1,
        cp,
        4,
        "Paper observation",
        0,
        "advisor@example.com",
        "paper",
      ]);
    for (const name of ["advisor","advisor2","advisor3"]) {
      const email = name+"@example.com";
      await call("organizer_action",[E,"grader",{email,enabled:true}]);
      for (let cp=1;cp<=5;cp++) {
        if (name==="advisor" || (name==="advisor2" && cp===1)) continue;
        await call("save_checkpoint",[E,T1,cp,4,"Independent score",0,email,"paper"]);
      }
    }
    const partial=(await call("organizer_results",[E]))[0];
    assert.equal(partial.workshops["1"].average,"3");
    assert.equal(partial.progress,"19");
    await call("save_checkpoint",[E,T1,1,3,"Adjustment",1,"advisor@example.com","paper"]);
    const adjusted=(await call("organizer_results",[E]))[0];
    assert.equal(adjusted.workshops["1"].average,"3.6666666666666667");
    assert.equal(adjusted.progress_sum,59);
    assert.equal(adjusted.progress,"19.6666666666666667");
    await call("save_checkpoint",[E,T1,1,4,"Final adjustment",2,"advisor@example.com","paper"]);
    const progressOnly = await call("organizer_results", [E]);
    assert.equal(progressOnly[0].progress, "20");
    assert.equal(progressOnly[0].pitch, null);
    assert.equal(progressOnly[0].overall_rank, null);
    await call("organizer_action", [
      E,
      "settings",
      { judging_open: true },
    ]);
    await login("judge");
    await assert.rejects(
      call("save_review", [E, T1, 0, perfect, {}, "", "", true]),
      /evidence/,
    );
    await assert.rejects(
      call("save_review", [E, T1, 0, { impact: 2.5 }, {}, "", "", false]),
      /whole number/,
    );
    const review = await call("save_review", [
      E,
      T1,
      0,
      perfect,
      evidence,
      "Private judge note",
      "Helpful student feedback",
      true,
    ]);
    assert.equal(review.status, "complete");
    await login("judge2");
    assert.equal(
      (await db.query("select * from judge_reviews")).rows.length,
      0,
    );
    await call("save_review", [
      E,
      T1,
      0,
      { ...perfect, impact: 2 },
      evidence,
      "Other private note",
      "Other feedback",
      false,
    ]);
    await login("org");
    let results = await call("organizer_results", [E]);
    assert.equal(results[0].pitch, 20);
    assert.equal(results[0].complete, false);
    assert.equal(results[0].overall_rank, null);
    await login("judge2");
    await call("save_review", [
      E,
      T1,
      1,
      { ...perfect, impact: 2 },
      evidence,
      "Other private note",
      "Other feedback",
      true,
    ]);
    await login("org");
    results = await call("organizer_results", [E]);
    assert.equal(results[0].pitch, 19);
    assert.equal(results[0].total, "39");
    assert.equal(results[0].complete, true);
    assert.equal(results[0].overall_rank, 1);
    await login("student");
    assert.equal(
      (await db.query("select * from review_feedback")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from judge_reviews")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from checkpoint_assessments")).rows.length,
      0,
    );
    await login("org");
    await call("organizer_action", [
      E,
      "settings",
      { feedback_released: true },
    ]);
    await login("student");
    assert.equal(
      (await db.query("select * from review_feedback")).rows.length,
      2,
    );
    assert.equal(
      (await db.query("select * from judge_reviews")).rows.length,
      0,
    );
    await login("other");
    assert.equal(
      (await db.query("select * from review_feedback")).rows.length,
      0,
    );
    await login("org");
    await call("organizer_action", [
      E,
      "settings",
      { feedback_released: false },
    ]);
    await login("student");
    assert.equal(
      (await db.query("select * from review_feedback")).rows.length,
      0,
    );
    // Perfect scores reach exactly 40; display rounding never affects calculations.
    await login("judge2");
    await call("save_review", [
      E,
      T1,
      2,
      perfect,
      evidence,
      "Private",
      "Feedback",
      true,
    ]);
    await login("org");
    const perfectResults = await call("organizer_results", [E]);
    assert.equal(perfectResults[0].total, "40");
    // Imports exercise exactly the production write paths and roll preview changes back.
    await login("org");
    const rows = [
      {
        team: "Team 1",
        checkpoint: "1",
        score: "1",
        observation: "Paper correction",
        scorer_email: "advisor@example.com",
      },
    ];
    const preview = await call("import_scores", [E, "checkpoint", rows, false]);
    assert.equal(preview.valid, true);
    assert.equal(preview.replacements, true);
    assert.equal(
      (
        await db.query(
          "select score from checkpoint_assessments where team_id=$1 and checkpoint=1",
          [T1],
        )
      ).rows[0].score,
      4,
    );
    await assert.rejects(
      call("import_scores", [E, "checkpoint", rows, true]),
      /Confirm score replacements/,
    );
    await call("import_scores", [E, "checkpoint", rows, true, true]);
    await call("import_scores", [E, "checkpoint", rows, true, true]);
    assert.equal(
      (await db.query("select count(*)::int n from checkpoint_assessments"))
        .rows[0].n,
      15,
    );
    const bad = await call("import_scores", [
      E,
      "checkpoint",
      [...rows, { ...rows[0], checkpoint: "2", score: "7" }],
      false,
    ]);
    assert.equal(bad.valid, false);
    const duplicate = await call("import_scores", [
      E,
      "checkpoint",
      [rows[0], rows[0]],
      false,
    ]);
    assert.equal(duplicate.valid, false);
    await assert.rejects(
      call("import_scores", [
        E,
        "checkpoint",
        [rows[0], { ...rows[0], checkpoint: "2", score: "7" }],
        true,
        true,
      ]),
      /invalid rows/,
    );
    // Corrections freeze the old snapshot, mark completed reviews stale, and need acknowledgment.
    await assert.rejects(
      call("save_project", [E, T1, 3, content, true, "Correction", false]),
      /Acknowledge/,
    );
    await call("save_project", [
      E,
      T1,
      3,
      { ...content, title: "Corrected" },
      true,
      "Correction",
      true,
    ]);
    results = await call("organizer_results", [E]);
    assert.equal(results[0].complete, false);
    assert.equal(results[0].stale_reviews, 2);
    // Immutable private PPTX files: only their team can upload and only submitted PPTX files reach judges.
    await login("student");
    await assert.rejects(call("prepare_artifact",[E,T1,"too-big.zip",52428801]),/50 MB/);
    const zip=await call("prepare_artifact",[E,T1,"project.zip",52428800]);
    await assert.rejects(call("register_artifact",[zip.id]),/incomplete/);
    await db.query("insert into storage.objects(bucket_id,name,metadata) values('project-zips',$1,$2)",[zip.path,{size:52428800,mimetype:"application/zip"}]);
    await call("register_artifact",[zip.id]);
    const zipVisible=async()=> (await db.query("select * from storage.objects where name=$1",[zip.path])).rows.length;
    assert.equal(await zipVisible(),1);
    await login("other");
    assert.equal(await zipVisible(),0);
    await assert.rejects(call("save_project",[E,T2,0,{...content,zip_id:zip.id}]),/ZIP/);
    await login("judge");
    assert.equal(await zipVisible(),0);
    await login("student");
    await assert.rejects(call("prepare_artifact", [E,T1,"slides.pdf",12]), /PPTX/);
    await assert.rejects(call("prepare_artifact", [E,T1,"slides.pptx",20971521]), /20 MB/);
    const artifact = await call("prepare_artifact", [E, T1, "slides.pptx", 12]);
    await db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('presentations',$1,$2)",
      [artifact.path, { size: 12, mimetype: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }],
    );
    await call("register_artifact", [artifact.id]);
    await assert
      .rejects(
        db.query("update storage.objects set metadata='{}' where name=$1", [
          artifact.path,
        ]),
        /permission denied|row-level security/,
      )
      .catch(async () => {
        assert.equal(
          (
            await db.query(
              "select metadata from storage.objects where name=$1",
              [artifact.path],
            )
          ).rows[0].metadata.size,
          12,
        );
      });
    await login("other");
    assert.equal(
      (await db.query("select * from artifacts where id=$1", [artifact.id]))
        .rows.length,
      0,
    );
    assert.equal(
      (
        await db.query("select * from storage.objects where name=$1", [
          artifact.path,
        ])
      ).rows.length,
      0,
    );
    await login("judge");
    assert.equal(
      (await db.query("select * from artifacts where id=$1", [artifact.id]))
        .rows.length,
      0,
    );
    await login("student");
    await call("save_project", [
      E,
      T1,
      4,
      { ...content, presentation_url: "", artifact_id: artifact.id, zip_id:zip.id },
      true,
    ]);
    await login("judge");
    assert.equal(await zipVisible(),1);
    assert.equal(
      (
        await db.query("select * from storage.objects where name=$1", [
          artifact.path,
        ])
      ).rows.length,
      1,
    );
    await login("org");
    await call("organizer_action", [
      E,
      "settings",
      { submission_deadline: "2099-01-01T00:00:00Z" },
    ]);
    // Forty-four simultaneous synthetic requests exercise optimistic concurrency, not silent overwrites.
    await login("student");
    const simultaneous = await Promise.allSettled(
      Array.from({ length: 44 }, (_, i) =>
        call("save_project", [
          E,
          T1,
          5,
          { ...content, title: "Concurrent " + i },
        ]),
      ),
    );
    assert.equal(
      simultaneous.filter((r) => r.status === "fulfilled").length,
      1,
    );
    assert.equal(
      simultaneous.filter((r) => r.status === "rejected").length,
      43,
    );
    console.log(
      "Verified 44 competing saves: one commit, 43 explicit version conflicts.",
    );
    await login("org");
    // A deadline is checked at save time, not only in the UI.
    await call("organizer_action", [
      E,
      "settings",
      { submission_deadline: "2020-01-01T00:00:00Z", scoring_locked: true },
    ]);
    await login("student");
    await assert.rejects(call("save_project", [E, T1, 6, content]), /locked/);
    await assert.rejects(
      call("prepare_artifact", [E, T1, "slides.pptx", 100]),
      /locked/,
    );
    await login("judge");
    await assert.rejects(
      call("save_review", [E, T1, 1, perfect, evidence, "", "", true]),
      /closed/,
    );
    await login("advisor2");
    await assert.rejects(
      call("save_checkpoint", [E, T1, 1, 1, "Late", 4]),
      /closed/,
    );
    console.log(
      "Verified team isolation, optimistic conflicts, frozen submissions, rotation handover, level one vs missing, individual averages, feedback release, transactional imports, stale reviews, deadlines and scoring locks.",
    );
  } finally {
    await db.close();
  }
});
test("CSV round trips, formula-safe exports, callback safety and Pacific deadlines", () => {
  assert.deepEqual(parseCSV('name,note\r\n"A, B","one\nline"\r\n'), [
    { name: "A, B", note: "one\nline" },
  ]);
  assert.throws(() => parseCSV("a,a\n1,2"));
  assert.throws(() => parseCSV("a,b\n1"));
  assert.ok(toCSV([{ name: '=HYPERLINK("bad")' }]).includes("'=HYPERLINK"));
  assert.equal(safeDestination("//evil.com"), "/workspaces");
  assert.equal(safeDestination("/judge/projects/abc"), "/judge/projects/abc");
  assert.equal(pacificISO("2026-12-22T22:25"), "2026-12-23T06:25:00.000Z");
  assert.equal(pacificInput("2026-12-23T06:25:00.000Z"), "2026-12-22T22:25");
});

test('the bulb entrance completes, dismisses smoothly and respects reduced motion',()=>{
 const intro=new IntroPlayback(0);
 assert.equal(intro.sample(0).running,true);
 const completed=intro.sample(INTRO_DURATION);
 assert.equal(completed.running,false);assert.equal(completed.reveal,1);assert.equal(completed.dock,1);
 const dismissed=new IntroPlayback(0);const before=dismissed.sample(1000);
 dismissed.dismiss(1000);assert.deepEqual(dismissed.sample(1000),before);
 assert.equal(dismissed.sample(1160).running,false);
 assert.equal(new IntroPlayback(0).sample(0,true).running,false);
 for(const [width,height] of [[1440,900],[390,844]]){
  const reveal=revealGeometry(width,height,width*.7,height*.3,1);
  for(const [x,y] of [[0,0],[width,0],[0,height],[width,height]])assert.ok(reveal.radius>Math.hypot(x-reveal.x,y-reveal.y));
  const wheel=heroWheelFrame(height*.85,height,height-(width<=700?72:84),false,width<=700,width,true);
  assert.equal(wheel.handoff,1);assert.equal(wheel.wheelX,0);assert.equal(wheel.wheelY,0);
  const focus=possibilityLayout(2,2,width,height,'Health');assert.equal(focus.scale,1);assert.equal(focus.opacity,1);
  assert.equal(possibilityPosition(0),0);assert.equal(possibilityPosition(1),5);
 }
});

test('the kinetic type scene turns, winds up and clears horizontally with stable endpoints',()=>{
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,640]]){
  const header=width<=700?72:84,travel=height*2.1;
  const start=galleryKineticFrame(header,width,height),wind=galleryKineticFrame(header-travel*.24,width,height),end=galleryKineticFrame(header-travel,width,height);
  assert.equal(start.progress,0);assert.ok(start.rotation>-90&&start.rotation<-45);assert.equal(start.rows.length,GALLERY_TYPE_ROWS);
  assert.equal(galleryKineticFrame(height,width,height).rotation,-90);
  assert.ok(wind.scale>start.scale);assert.ok(wind.rows[0].x>start.rows[0].x);
  assert.equal(end.progress,1);assert.equal(end.hidden,true);assert.equal(Math.abs(end.rotation),0);
  assert.ok(end.rows.every(row=>row.x<-100&&Number.isFinite(row.x)));
  assert.ok(wind.rotation>start.rotation&&wind.rotation<0);
  const diagonal=galleryKineticFrame(header-travel*.36,width,height);
  assert.ok(diagonal.rotation>wind.rotation&&diagonal.rotation<0);
  assert.ok(diagonal.rows[0].travelX < wind.rows[0].travelX);
  const sideways=[.75,.85,1].map(p=>galleryKineticFrame(header-travel*p,width,height));
  assert.ok(sideways.every(pose=>Math.abs(pose.rotation)<1e-8));
  assert.ok(sideways[0].rows[0].travelX>sideways[1].rows[0].travelX&&sideways[1].rows[0].travelX>sideways[2].rows[0].travelX);
  const poses=[0,.2,.5,.8,1].map(p=>galleryKineticFrame(header-travel*p,width,height));
  const reverse=[1,.8,.5,.2,0].map(p=>galleryKineticFrame(header-travel*p,width,height)).reverse();
  assert.deepEqual(poses,reverse);
  for(const pose of poses)for(const row of pose.rows)assert.ok(Number.isFinite(row.x)&&row.opacity>=0&&row.opacity<=1);
  assert.equal(galleryKineticFrame(header,width,height,true).hidden,true);
 }
 assert.equal(galleryKineticFrame(84,1280,600).travel,0);
});


test('wheel reading time can expand while the approved type sweep keeps its pace',()=>{
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,640]]){
  const header=width<=700?72:84,wheelScroll=height*PAGE_RHYTHM.wheelTravel;
  const arc=wheelRadius(width,height-header)*WHEEL_STEP_DEGREES*Math.PI/180*5;
  const typeScroll=height*PAGE_RHYTHM.typeTravel;
  const span=PAGE_RHYTHM.typeSweepEnd-PAGE_RHYTHM.typeSweepStart;
  for(const q of [.2,.4,.65,.85]){
    const delta=.00001;
    const wheelSpeed=arc*(rhythmProgress(q+delta)-rhythmProgress(q))/(delta*wheelScroll);
    const sample=(p:number)=>galleryKineticFrame(header-typeScroll*(PAGE_RHYTHM.typeSweepStart+span*p),width,height).rows[0].x;
    const typeSpeed=-(sample(q+delta)-sample(q))*1.77/(delta*typeScroll*span);
    assert.ok(Math.abs(typeSpeed-wheelSpeed*PAGE_RHYTHM.wheelTravel/PAGE_RHYTHM.typePaceReference)<1e-7,`shared speed at ${width}px, ${q}`);
  }
  assert.ok(explorationGain(width,height)>0);
 }
 assert.equal(rhythmProgress(-1),0);assert.equal(rhythmProgress(2),1);
 for(let i=1;i<=100;i++)assert.ok(rhythmProgress(i/100)>rhythmProgress((i-1)/100));
});


test('portrait type travel stays proportional and uses the same reversible endpoints',()=>{
 for(const [width,height,days] of [[1440,900,1585],[820,1180,1360],[390,844,1180],[320,640,1180]]){
  const travel=galleryTravelBudget(height,days),header=width<=700?72:84;
  assert.ok(travel<=height*PAGE_RHYTHM.typeTravel);
  assert.ok(travel<=Math.max(height*1.1,days*1.05));
  assert.equal(galleryKineticFrame(header,width,height,false,travel).progress,0);
  assert.equal(galleryKineticFrame(header-travel,width,height,false,travel).progress,1);
  assert.equal(galleryTravelBudget(height,days,true),0);
 }
 assert.equal(galleryTravelBudget(600,1560),0);
});


test('wheel opens on Environment and gives the first themes time before accelerating',()=>{
 for(const [width,height] of [[1440,900],[390,844]]){
  const early=heroWheelFrame(height*.73,height,height-84,false,width<=700,width,true);
  assert.equal(early.wheelLead,0);
  const settled=heroWheelFrame(height*.85,height,height-84,false,width<=700,width,true);
  assert.equal(settled.wheelProgress,0);
  assert.equal(wheelReadingProgress(0),0);assert.equal(wheelReadingProgress(1),1);
  assert.ok(wheelReadingProgress(.5)*5<1.4);
  assert.ok(wheelReadingProgress(.7)*5<2.6);
  for(let i=1;i<=100;i++)assert.ok(wheelReadingProgress(i/100)>wheelReadingProgress((i-1)/100));
 }
});



test('inactive time does not consume the intro or its dismissal',()=>{
 const intro=new IntroPlayback(100);
 const before=intro.sample(600);intro.pause(600);
 assert.deepEqual(intro.sample(5600),before);
 assert.equal(intro.elapsed(5600),500);
 intro.resume(5600);
 assert.deepEqual(intro.sample(5700),{...introFrame(600),running:true});
 intro.dismiss(5700);const dismissal=intro.sample(5780);intro.pause(5780);
 assert.deepEqual(intro.sample(10780),dismissal);
 intro.resume(10780);assert.equal(intro.sample(10860).running,false);
});

test('compositor keyframes preserve the approved logo travel at every sample',()=>{
 for(const [width,height] of [[1440,900],[390,844]]){
  const slot={left:32,top:20,width:82,height:44};
  for(const keyframe of posterIdentityKeyframes({width,height},slot)){
   const t=posterIdentityTransform({width,height},slot,introFrame(Number(keyframe.offset)*INTRO_DURATION));
   assert.equal(keyframe.transform,`translate3d(${t.x}px,${t.y}px,0) scale(${t.scale})`);
  }
 }
});


test('the lightweight assembled mark uses the existing logo paths',()=>{
 const asset=readFileSync('src/assets/yic-assembled.svg','utf8');
 const letters=readFileSync('src/landing/LayeredWordmark.tsx','utf8');
 const bulb=readFileSync('src/landing/Bulb.tsx','utf8');
 for(const match of letters.matchAll(/const [yc] = '([^']+)'/g))assert.ok(asset.includes(match[1]));
 for(const match of bulb.matchAll(/data-morph-to="([^"]+)"/g))assert.ok(asset.includes(match[1]));
 assert.ok(asset.includes('viewBox="0 0 660 340"'));
 assert.ok(asset.includes('translate(201 78) scale(.85)'));
});

test("organizers grant and revoke all 45 checkpoints without exposing scores to teams", async () => {
 const db=await database();
 try {
  const users=["org","advisor","advisor2","student"];
  for (const u of users) {
   await db.query("insert into auth.users values($1,$2,now())",[ids[u],u+"@example.com"]);
   await db.query("insert into auth.identities values($1,'google')",[ids[u]]);
   await db.query("insert into roster(event_id,email,name,roles) values($1,$2,$3,$4)",[E,u+"@example.com",u,[people.find(p=>p[0]===u)![1]]]);
  }
  await db.exec("insert into teams(event_id,name,presentation_order) select '"+E+"','Team '||n,n from generate_series(1,9) n; update events set scoring_locked=false");
  const team=(await db.query("select id from teams where presentation_order=9")).rows[0].id;
  await db.query("insert into memberships values($1,'student@example.com',$2)",[E,team]);
  const login=async(u:string)=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ids[u]]);
   await db.exec("set role authenticated");
  };
  const grant=(u:string,enabled=true)=>db.query("select organizer_action($1,'grader',$2)",[E,{email:u+"@example.com",enabled}]);
  const workspace=async(role:string)=>value(await db.query("select workspace($1,$2)",[E,role]));
  const save=(v:number)=>db.query("select save_checkpoint($1,$2,5,3,'Private grader note',$3)",[E,team,v]);
  await login("advisor");
  await assert.rejects(grant("advisor"),/Organizer access/);
  await assert.rejects(save(0),/not assigned/);
  await login("org");
  await assert.rejects(grant("student"),/active advisor/);
  await grant("advisor"); await grant("advisor2");
  await login("advisor");
  const w=await workspace("advisor");
  assert.equal(w.teams.length,9);
  assert.equal(w.assignments.length,45);
  await save(0);
  await login("advisor2");
  assert.equal((await workspace("advisor")).assessments.length,0);
  await save(0);
  await assert.rejects(save(0),/score changed/);
  await save(1);
  await login("student");
  assert.deepEqual((await workspace("student")).assessments,[]);
  assert.equal((await workspace("student")).checkpoint_view,null);
  assert.deepEqual(value(await db.query("select private.checkpoint_view($1)",[E])),[]);
  assert.equal((await db.query("select * from checkpoint_assessments")).rows.length,0);
  await login("org"); await grant("advisor",false);
  await login("advisor");
  await assert.rejects(save(2),/not assigned/);
  const viewer=await workspace("advisor");
  assert.equal(viewer.teams.length,0);
  assert.equal(viewer.checkpoint_view.length,9);
  assert.deepEqual(viewer.checkpoint_view[8],{id:team,name:"Team 9",counts:{"5":1}});
  assert.deepEqual(viewer.assessments,[]);
  assert.deepEqual(viewer.assignments,[]);
  assert.equal((await db.query("select * from checkpoint_assessments")).rows.length,0);
 } finally {await db.close();}
});
