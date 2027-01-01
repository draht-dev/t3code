# ader

T3 Code can run [ader](https://ader.draht.dev), the terminal coding agent in Rust, through its rpc
mode. ader keeps its own models, credentials and `ader.toml` permissions.

## Set Up ader

1. Install ader on the machine running the T3 Code server:

   ```sh
   curl -fsSL https://ader.draht.dev/install.sh | sh
   ```

   T3 Code needs an ader build whose rpc mode has `new_session`. Older builds start every message
   without the earlier ones, so T3 Code refuses to use them and asks you to update.

2. Set the credential of your model provider, such as `ANTHROPIC_API_KEY`, in the environment of
   the T3 Code server or in the provider's environment variables in Settings.
3. Open T3 Code Settings, enable ader, and refresh the provider.

If `ader` is not on the server's `PATH`, set ader's binary path. Launch arguments such as
`--effort high` are passed to `ader --mode rpc`. T3 Code sets `--mode`, `-C` and `--model` itself.

## How It Works

Each T3 Code thread runs one ader process, and the messages of a thread share one conversation.
The **ader default** model uses ader's configured `model.use`, including a role from
`.draht/router.json`. Choosing another model starts a new thread, because ader fixes the model when
it starts.

ader never asks for approval. It applies the limits of your global and project `ader.toml`, so the
only permission mode T3 Code offers for ader is full access.

## Limits

- ader cannot steer a running turn, roll back or fork a conversation.
- After the T3 Code server restarts, the thread's ader process starts with an empty conversation.
- Attached files are named by path in the message. ader reads them only if its `ader.toml` allows
  that path.
- ader reports a script's file and command calls when the script ends, not while it runs.
