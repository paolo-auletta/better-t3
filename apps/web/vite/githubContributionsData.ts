// oxlint-disable effecttsgo/node-builtin-import -- Runs in Vite and in a plain Node service, outside the Effect runtime; it shells out to `gh`.
import * as NodeChildProcess from "node:child_process";

const CACHE_MS = 15 * 60_000;

const QUERY = `query {
  viewer {
    login
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const LEVELS: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

interface GraphQLResponse {
  readonly data?: {
    readonly viewer: {
      readonly login: string;
      readonly contributionsCollection: {
        readonly contributionCalendar: {
          readonly totalContributions: number;
          readonly weeks: ReadonlyArray<{
            readonly contributionDays: ReadonlyArray<{
              readonly date: string;
              readonly contributionCount: number;
              readonly contributionLevel: string;
            }>;
          }>;
        };
      };
    };
  };
}

function gh(args: ReadonlyArray<string>, token?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "gh",
      args,
      {
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        env: token ? { ...process.env, GH_TOKEN: token } : process.env,
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/**
 * Runs `gh` locally so the GitHub token never reaches the page. `T3CODE_GITHUB_LOGIN` (for
 * example in the repo's gitignored `.env`) pins one signed-in `gh` account, so switching the
 * active account doesn't switch the calendar.
 */
export async function fetchContributions(): Promise<string> {
  const login = process.env.T3CODE_GITHUB_LOGIN?.trim();
  const token = login
    ? await gh(["auth", "token", "--hostname", "github.com", "--user", login]).then(
        (value) => value.trim(),
        () => undefined,
      )
    : undefined;
  const stdout = await gh(["api", "graphql", "-f", `query=${QUERY}`], token);
  const viewer = (JSON.parse(stdout) as GraphQLResponse).data?.viewer;
  if (!viewer) throw new Error("GitHub returned no viewer");
  const calendar = viewer.contributionsCollection.contributionCalendar;
  return JSON.stringify({
    login: viewer.login,
    total: calendar.totalContributions,
    fetchedAt: new Date().toISOString(),
    days: calendar.weeks.flatMap((week) =>
      week.contributionDays.map((day) => ({
        date: day.date,
        count: day.contributionCount,
        level: LEVELS[day.contributionLevel] ?? 0,
      })),
    ),
  });
}

/** Caches for 15 minutes and shares one in-flight request between callers. */
export function createContributionsReader(): () => Promise<string> {
  let cached: { body: string; at: number } | undefined;
  let pending: Promise<string> | undefined;
  return () => {
    if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.body);
    pending ??= fetchContributions()
      .then((body) => {
        cached = { body, at: Date.now() };
        return body;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
