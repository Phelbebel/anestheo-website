/* ───────────────────────────────────────────────────────────────────────────
   supabase-admin-mock.js — the same stand-in, signed in as a platform admin.

   RECONSTRUCTED 2026-12-26. The original lived at /tmp/adm/adminmock.js and
   is not recoverable; accessnav.test.js was the only suite that read it and
   it had been crashing on ENOENT. This file is written from what the suite
   and admin.html actually require, which is a short list:

     · a real session and user, so auth.js does not bounce to the sign-in page
     · rpc('is_platform_admin') resolving TRUE, which is the single gate
       admin.html checks before it will render
     · rpc('admin_search') resolving an empty result, so the accounts view
       renders its empty state instead of throwing
     · from('profiles') and from('admin_audit_log') resolving empty

   It deliberately returns no rows. accessnav asserts WHO REACHES the admin
   surface and that the page raises no error; it does not assert on content,
   and inventing fake accounts here would be inventing test data nobody wrote.

   If the real fixture resurfaces, prefer it and delete this.
   ──────────────────────────────────────────────────────────────────────── */
(function(g){
  var UID = '9e000000-0000-4000-8000-00000000cafe';
  var USER = { id: UID, email: 'admin@t.test', role: 'authenticated',
               user_metadata: { full_name: 'Dana Levi' }, app_metadata: {} };
  var SESSION = { access_token: 'test-token', token_type: 'bearer',
                  expires_in: 3600, user: USER };

  function chain(){
    var o = {};
    ['select','insert','update','upsert','delete','eq','neq','in','is','order',
     'limit','single','maybeSingle','gte','lte','like','ilike','or','filter',
     'range','match'].forEach(function(m){ o[m] = function(){ return o; }; });
    o.then = function(res){ return Promise.resolve({ data: [], error: null }).then(res); };
    return o;
  }

  g.supabase = { createClient: function(){ return {
    auth: {
      getSession: function(){ return Promise.resolve({ data:{ session: SESSION }, error:null }); },
      getUser:    function(){ return Promise.resolve({ data:{ user: USER }, error:null }); },
      onAuthStateChange: function(cb){
        if (typeof cb === 'function') { try { cb('SIGNED_IN', SESSION); } catch(e){} }
        return { data:{ subscription:{ unsubscribe:function(){} } } };
      },
      signInWithPassword: function(){ return Promise.resolve({ data:{ session: SESSION, user: USER }, error:null }); },
      signOut: function(){ return Promise.resolve({ error:null }); }
    },
    from: function(){ return chain(); },
    /* The one call that matters: admin.html renders only if this is true. */
    rpc: function(name){
      if (name === 'is_platform_admin') return Promise.resolve({ data:true, error:null });
      if (name === 'admin_search')      return Promise.resolve({ data:[],   error:null });
      return Promise.resolve({ data:null, error:null });
    },
    storage: { from: function(){ return {
      getPublicUrl: function(){ return { data:{ publicUrl:'' } }; },
      upload:       function(){ return Promise.resolve({ data:null, error:null }); } }; } },
    channel: function(){ return { on:function(){ return this; }, subscribe:function(){ return this; } }; },
    removeChannel: function(){}
  }; } };
})(window);
