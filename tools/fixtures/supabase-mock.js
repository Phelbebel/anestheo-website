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
  /* The suites set window.__TEST_PROFILE before the page scripts run. The
     APPLICATION does not read it - grep: no non-test file mentions it - so
     the original fixture must have, and that is the piece whose absence kept
     five suites from rendering a signed-in UI at all. The contract is visible
     in the suites and in auth.js and is implemented, not guessed:

       · auth.js calls from('profiles').select(...).eq('id', uid).maybeSingle()
         and expects ONE row, so the profile query returns the test profile.
       · a profile means a session, so auth.getSession/getUser answer from it.
       · with no __TEST_PROFILE the fixture behaves as before: signed out. */
  function profile(){
    try { return g.__TEST_PROFILE || null; } catch(e){ return null; }
  }
  function user(){
    var p = profile();
    if (!p) return null;
    return { id: p.id, email: p.email, role: 'authenticated',
             user_metadata: { full_name: p.full_name }, app_metadata: {} };
  }
  function session(){
    var u = user();
    return u ? { access_token:'test-token', token_type:'bearer',
                 expires_in:3600, user:u } : null;
  }

  /* A call log, so a suite can assert WHAT was sent and not only what was
     rendered. Named __LC_CALLS because that is the name the suites use. */
  g.__LC_CALLS = [];
  function record(kind, detail){
    try { g.__LC_CALLS.push(Object.assign({ kind: kind }, detail || {})); } catch(e){}
  }
  g.__LC_RECORD = record;

  function result(rows){ return { data: rows, error: null }; }

  function chain(table){
    var o = {}, single = false, wantId = null;
    ['select','insert','update','upsert','delete','eq','neq','in','is','order',
     'limit','gte','lte','like','ilike','or','filter','range','match']
      .forEach(function(m){
        o[m] = function(a, b){
          if (m === 'eq' && a === 'id') wantId = b;
          if (m === 'upsert' || m === 'insert' || m === 'update') record(m, { table: table, row: a });
          return o;
        };
      });
    o.single     = function(){ single = true; return o; };
    o.maybeSingle= function(){ single = true; return o; };
    o.then = function(res, rej){
      var rows = [];
      if (table === 'profiles'){
        var p = profile();
        if (p && (wantId === null || wantId === p.id)) rows = [p];
      }
      var out = single ? { data: rows.length ? rows[0] : null, error: null } : result(rows);
      return Promise.resolve(out).then(res, rej);
    };
    return o;
  }

  g.supabase = { createClient: function(){ return {
    auth: {
      getSession: function(){ return Promise.resolve({ data:{ session: session() }, error:null }); },
      getUser:    function(){ return Promise.resolve({ data:{ user: user() }, error:null }); },
      onAuthStateChange: function(cb){
        if (typeof cb === 'function' && session()){
          try { cb('SIGNED_IN', session()); } catch(e){}
        }
        return { data:{ subscription:{ unsubscribe:function(){} } } };
      },
      signInWithPassword: function(){ return Promise.resolve({ data:{ session: session(), user: user() }, error:null }); },
      signOut: function(){ return Promise.resolve({ error:null }); }
    },
    from: function(table){ return chain(table); },
    rpc: function(fn, p){
      record('rpc', { fn: fn, args: p });
      var pr = profile();
      if (fn === 'is_platform_admin') return Promise.resolve({ data: !!(pr && pr.is_admin), error:null });
      return Promise.resolve({ data: null, error: null });
    },
    storage: { from: function(){ return {
      getPublicUrl: function(){ return { data:{ publicUrl:'' } }; },
      upload:       function(){ return Promise.resolve({ data:null, error:null }); } }; } },
    channel: function(){ return { on:function(){ return this; }, subscribe:function(){ return this; } }; },
    removeChannel: function(){}
  }; } };
})(window);
