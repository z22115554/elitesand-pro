'use strict';

const express = require('express');
const requirePin = require('../../middleware/require-pin');
const { getClientAddress, isLoopbackAddress } = require('../../utils/pin-setup-policy');

const local = req => isLoopbackAddress(getClientAddress(req));
function handle(fn) {
  return (req, res) => {
    try { return res.json(fn(req)); }
    catch (err) {
      const status = [400,403,404,409,413,503].includes(err?.status) ? err.status : 503;
      const code = status === 503 ? 'STORE_UNAVAILABLE' : err.code;
      return res.status(status).json({code});
    }
  };
}
function createRouter({audience, show, twitch, campaigns=[]}) {
  const router = express.Router();
  const previous = campaigns.flatMap(([key,event])=>{
    const goal = event.archivedGoal?.();
    if (!goal || !(goal.base>0) || !(goal.target>0)) return [];
    const {title,target,base,endsAt}=goal;
    return [{key,title,target,base,endsAt}];
  });
  router.use((req,res,next) => {res.set('Cache-Control','no-store'); next();});
  router.get('/',requirePin,handle(req => {
    const state = audience.control(twitch.status());
    const isLocal = local(req);
    if (!isLocal) state.youtube = {state:state.youtube.state,source:state.youtube.source};
    return {...state, previous, local:isLocal, output:show.getSettings().output};
  }));
  router.get('/overview',requirePin,handle(() => show.overview()));
  router.post('/stop-all',requirePin,handle(req => {
    if (!req.is('application/json')) throw Object.assign(new Error(), {code:'INVALID_ROUTING', status:400});
    show.clearAll();
    return {ok:true};
  }));
  router.get('/editor',requirePin,handle(() => ({settings:show.getSettings()})));
  router.post('/trial',requirePin,handle(({body}) => {
    if (show.status().hidden) return {ok:false, code:'OVERLAY_TEST_HIDDEN'};
    const id = typeof body?.designId === 'string' && body.designId && show.test('alert', {
      designId:body.designId.slice(0,100), live:body.live, name:body.name, amountText:body.amountText,
      count:body.count, months:body.months, message:body.message,
    });
    return id ? {ok:true, queued:show.snapshot().active?.id !== id} : {ok:false,code:'OVERLAY_TEST_NOT_ACCEPTED'};
  }));
  router.post('/channel',requirePin,handle(({body}) => audience.saveChannel(body?.type,body?.config,body?.expectedRevision)));
  router.post('/layout',requirePin,handle(({body}) => audience.saveLayout(body)));
  router.get('/shortcuts',requirePin,handle(() => ({items:audience.getShortcuts()})));
  router.post('/shortcuts',requirePin,handle(({body}) => audience.shortcuts(body?.items,body?.expectedRevision)));
  router.post('/trigger',requirePin,handle(({body}) => audience.trigger(body)));
  router.post('/preview',requirePin,handle(({body}) => audience.preview(body)));
  router.post('/goals',requirePin,handle(({body}) => audience.goal('save',null,body)));
  router.post('/goals/:id/credits',requirePin,handle(({params,body}) => audience.credits(params.id,body?.stop === true,body?.expectedRevision)));
  for (const action of ['adjust','undo','reset','removeEntry']) {
    router.post('/goals/:id/'+action,requirePin,handle(({params,body}) => audience.goal(action,params.id,body)));
  }
  router.delete('/goals/:id',requirePin,handle(({params,body}) => audience.goal('remove',params.id,body)));
  router.post('/youtube',requirePin,handle(req => {
    if (!local(req)) throw Object.assign(new Error(),{code:'LOCAL_ONLY', status:403});
    if (!req.is('application/json') || !isLoopbackAddress(req.hostname.replace(/^\[|\]$/g,''))) {
      throw Object.assign(new Error(),{code:'LOCAL_ONLY',status:403});
    }
    return audience.youtube.command(req.body);
  }));
  return router;
}
module.exports = {createRouter};
