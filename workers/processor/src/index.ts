type Msg = { jobId: string; taskId: string; fail?: boolean };

export default {
  async queue(batch: MessageBatch<Msg>) {
    for (const m of batch.messages) {
      console.log(JSON.stringify({ evt: "task", attempt: m.attempts, ...m.body }));
      if (m.body.fail) throw new Error("forced failure");
      m.ack();
    }
  },
};
