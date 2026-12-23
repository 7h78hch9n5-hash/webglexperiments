/* Effects layer (an adjustment layer): it draws nothing of its own. Its effects work on everything under it in the stack, and
   the result is laid back over with its opacity and blend, only while its clip runs on the timeline. So an effect can start and
   stop, be keyed, loop and fade like any layer, and a layer above it stays clean. The engine does the work (kind.adjust). */
export default {
  kind: 'adjust', name: 'Effects layer', adjust: true,
  create() {
    return { tabs: [], render() {} };
  },
};
