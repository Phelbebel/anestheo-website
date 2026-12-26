/* ───────────────────────────────────────────────────────────────────────────
   supabase-mock.js — stand-in for the Supabase CDN bundle.

   WHY THIS FILE IS IN THE REPOSITORY. It used to live at /tmp/adm/mock.js,
   outside the tree and uncommitted, and all 26 browser suites read it from
   there. On a clean checkout every one of them crashed with ENOENT before
   printing a single assertion — a test that cannot run from a clean clone is
   not a test, it is a file that passed once on somebody's machine. On
   2026-12-26 eight suites were in exactly that state in a fresh container.

   The sandbox cannot reach cdn.jsdelivr.net, so the suites intercept that
   request and serve this instead. It provides just enough surface for
   auth.js and supabase.js to initialise without throwing, so the page under
   test renders its real UI rather than an error page.

   It reports NO SESSION. A suite that needs a signed-in administrator uses
   supabase-admin-mock.js next to this file.

   WHAT THIS FIXTURE DOES NOT DO, STATED SO NOBODY HAS TO FIND OUT. The file
   recovered on 2026-12-26 is a REDUCED stand-in. It initialises the client
   and returns empty results, which is all 25 of the 30 suites need. Five
   suites drive a richer harness that the original fixture evidently had and
   this one does not:

     care-request-verification, doctor-lifecycle, doctor-onboarding-split,
     new-patient-modal, pending-role-gate

   They expect a call log and a named RPC dispatcher - window.__LC_CALLS,
   __LC_DB, __LC_MODE, __LC_UID, __LC_PENDING_DOCTOR, record('rpc'),
   record('upsert'), and literal source anchors such as
   "if(fn === 'submit_doctor_onboarding'){" which they rewrite by string
   replacement to simulate older database versions.

   That contract is NOT reconstructed here. It could only be guessed at from
   what the suites assert, and a guessed harness produces failures that look
   like product defects and are not - which is worse than a suite that
   plainly does not run. If the original fixture resurfaces, drop it in and
   those five come back. Until then they are listed as blocked, with the
   reason, in docs/REGRESSION_2026_12_26.md.

   Override with NB_MOCK=/path/to/other.js where a suite reads that variable.
   ──────────────────────────────────────────────────────────────────────── */
(function(g){
  function chain(){ var o={}; ['select','insert','update','upsert','delete','eq','neq','in','is',
    'order','limit','single','maybeSingle','gte','lte','like','ilike','or','filter','range','match']
    .forEach(function(m){ o[m]=function(){ return o; }; });
    o.then=function(res){ return Promise.resolve({data:[],error:null}).then(res); };
    return o; }
  g.supabase={ createClient:function(){ return {
    auth:{ getSession:function(){return Promise.resolve({data:{session:null},error:null});},
           getUser:function(){return Promise.resolve({data:{user:null},error:null});},
           onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}};},
           signInWithPassword:function(){return Promise.resolve({data:{},error:null});},
           signOut:function(){return Promise.resolve({error:null});} },
    from:function(){ return chain(); },
    rpc:function(){ return Promise.resolve({data:null,error:null}); },
    storage:{ from:function(){ return { getPublicUrl:function(){return {data:{publicUrl:''}};},
                                        upload:function(){return Promise.resolve({data:null,error:null});} }; } },
    channel:function(){ return { on:function(){return this;}, subscribe:function(){return this;} }; },
    removeChannel:function(){} }; } };
})(window);
