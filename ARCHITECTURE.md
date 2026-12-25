# Krikbuzz Live: Architecture

## System diagram
```mermaid
flowchart LR
  Fan["Fan's browser<br/>(Next.js static app)"]
  subgraph Server["Express server (single Node process)"]
    API["REST API<br/>auth, predictions, chat, ask"]
    Hub["WebSocket hub<br/>/ws"]
    Sim["Ball simulator<br/>every 2 s"]
    AI["AI module"]
  end
  DB[(MongoDB)]
  LLM["Groq LLM"]

  Fan -- HTTP --> API
  Hub -- live balls, chat, commentary --> Fan
  Sim -- save ball --> DB
  Sim -- broadcast --> Hub
  API --> DB
  Hub -- replay missed balls --> DB
  Sim --> AI
  API --> AI
  AI --> LLM
```

## Reconnect and replay
```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  participant D as MongoDB
  C->>S: connect /ws?matchId=demo&since=120
  Note over S: queue new live balls
  S->>D: balls with seq > 120
  D-->>S: 121, 122, 123
  S-->>C: 121, 122, 123
  S-->>C: queued balls (duplicates skipped)
  S-->>C: live balls
```

## Data model
```mermaid
erDiagram
  USER ||--o{ PREDICTION : makes
  USER {
    string email UK
    string name
    string hash "bcrypt"
    string role "fan or admin"
  }
  BALL {
    string matchId
    int seq
    int innings
    int over
    int ballNo
    string batter
    string bowler
    int runs
    int offBat
    string extra
    boolean wicket
    int score "innings total"
    int wickets "innings total"
    int legal "legal balls"
    int_array crease "batting positions"
    boolean end "innings over"
    string commentary
    number at
  }
  PREDICTION {
    string matchId
    ObjectId user
    int innings
    int over
    string bucket
    int points "null until scored"
  }
  CHAT {
    string matchId
    string name
    string text
    number at
  }
```

**Indexes**
- `User.email`: unique.
- `Ball (matchId, seq)`: unique, used for replay.
- `Ball (matchId, innings, over)`: used for over scoring.
- `Prediction (matchId, user, innings, over)`: unique, blocks double predictions.

The single demo match is defined in code, not stored. The leaderboard is calculated from predictions when requested.

## Trade-offs
| Decision | Benefit | Cost |
|---|---|---|
| Native `ws` instead of Socket.IO | Matches the required plain WebSocket contract | Reconnect logic is written by hand |
| Running totals stored on each ball | Score reads are fast, and the simulator resumes after restart | Correcting an old ball would mean updating later ones |
| Single server instance | Simple, with no Redis | Cannot scale horizontally as it is |
| Next.js static export served by Express | One deployment and one URL | No server-side rendering |
| AI picks only the question type | Answers can't contain invented numbers | Only a few kinds of question work |
| Commentary runs after the broadcast | The live feed never waits for the AI | Lines can change after appearing, and many stay as templates |
| Word list plus AI moderation | Still works if Groq fails | Some abuse can slip through during failures |
| Rate limit kept in memory | Fast and simple | Resets on restart and isn't shared between servers |
| JWT in `localStorage` | Easy to use | Exposed if the site has an XSS flaw |

## Known gaps
- A crash between an over's last ball and scoring would leave those predictions unscored.
- Balls are never deleted, so storage keeps growing.
- At large scale we would add Redis pub/sub, a separate simulator process, several WebSocket servers and a cached leaderboard.