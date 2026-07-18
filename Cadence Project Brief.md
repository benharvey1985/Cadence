# Cadence: Open-Source Self-Hosted Running Platform

**Project:** Community-driven alternative to Runna  
**License:** MIT (free to use, modify, redistribute)  
**Philosophy:** Privacy-first, locally-controlled, community-maintained  
**Cost:** Free forever. Self-hosted by users.  

---

## Vision

A completely open-source, self-hosted running training platform that users can deploy on their own servers or home machines. No accounts on external servers. No data leaving their control. No subscriptions. No ads. No tracking. Just a tool runners can own and modify themselves.

For running clubs, teams, coaches, and privacy-conscious individuals who want full control over their training data.

---

## Architecture Overview

```
┌─────────────────┐     ┌─────────────────┐
│   iOS App       │     │  Android App    │
│ (React Native)  │────▶│ (React Native)  │
└─────────────────┘     └─────────────────┘
         │                      │
         └──────────┬───────────┘
                    │ HTTPS/REST API
         ┌──────────▼──────────┐
         │  Backend Server     │
         │  (Node.js/Python)   │
         │   (Open Source)     │
         ├─────────────────────┤
         │ • Auth              │
         │ • Plans             │
         │ • Workouts          │
         │ • Community         │
         │ • Integrations      │
         └──────────┬──────────┘
                    │
         ┌──────────▼──────────┐
         │   PostgreSQL        │
         │   (Local/Self-host) │
         └─────────────────────┘
```

---

## What This Project Is

✅ **Free forever** - MIT licensed, no paywalls ever  
✅ **Fully open-source** - See all the code, modify it  
✅ **Self-hosted** - Run on your own server/machine  
✅ **Community-driven** - Anyone can contribute features  
✅ **Privacy-focused** - Your data stays on your server  
✅ **Zero tracking** - No analytics, no external calls  
✅ **Cross-platform** - iOS, Android, web  

---

## What This Project Is NOT

❌ **Not a SaaS** - No cloud platform  
❌ **Not commercial** - No paid tiers, no upsells  
❌ **Not trying to compete on coaching** - Focus on the platform, not expert advice  
❌ **Not complicated** - Designed to be simple and maintainable  
❌ **Not for everyone** - Requires some technical setup (self-hosting)  

---

## Core Features (MVP)

### 1. **Training Plans**
- Pre-built templates: 5K, 10K, Half Marathon, Marathon, Custom
- Customization: race date, training days/week, duration
- Simple rule-based plan generation
- Estimated race time calculator
- Plan progress tracking

### 2. **Workout Logging**
- Log distance, duration, pace, perceived effort
- View planned vs. actual performance
- Weekly and monthly progress charts
- Personal records tracking
- Workout history and notes

### 3. **Weekly View**
- See this week's planned workouts
- Quick tap to log completion
- View upcoming weeks
- Mark workouts as done/skipped

### 4. **Dashboard**
- Monthly mileage totals
- Pace trends over time
- Streak tracking (consecutive days)
- Recent activity summary
- Personal bests

### 5. **Mobile Apps (iOS & Android)**
- React Native for code sharing
- View weekly workouts
- Log workouts with timer option
- See progress and stats
- Mobile-first design
- Works offline, syncs when connected

### 6. **Community Features**
- Create running groups/clubs
- Add friends and view their activity
- Group messaging
- Simple leaderboards (local/monthly)
- Comment on workouts
- Activity feed

### 7. **Admin Dashboard** (Self-hosting)
- User management
- Server health/status
- Database backups
- Logs and errors
- Basic configuration

---

## Technology Stack

### **Backend - Choose One**

**Option A: Node.js (Recommended for most)**
```
Express.js + TypeScript
├── Simple and fast to develop
├── Huge npm ecosystem
├── Good async/non-blocking
├── Easy deployment
└── Large community
```

**Option B: Python (If you prefer Python)**
```
FastAPI + PostgreSQL
├── Modern and intuitive
├── Type hints built-in
├── Auto-generated API docs
├── Great for future ML tasks
└── Excellent async support
```

### **Database**
```
PostgreSQL
├── Open-source and reliable
├── ACID compliance (data safety)
├── JSON support (flexible data)
├── Perfect for time-series (workouts)
├── Scales well
```

### **Caching (Optional)**
```
Redis
├── Optional but recommended
├── Session management
├── Real-time features
├── Performance boost
```

### **Mobile Apps**
```
React Native
├── One codebase, iOS + Android
├── Fast development
├── Access to native APIs
├── Large community and libraries
```

**Alternatives:**
```
Flutter (if you prefer)
├── Even faster performance
├── Excellent UI components
├── Single codebase
├── Great documentation
```

### **Deployment**
```
Docker + Docker Compose
├── All services in containers
├── Easy self-hosting
├── Reproducible environments
├── Simple to scale
```

### **Hosting**
```
Self-hosted options:
├── VPS ($5-20/month): DigitalOcean, Vultr, Linode, Hetzner
├── Home server: Dedicated machine, NAS, Raspberry Pi
├── Local machine: Run locally on your computer
├── Kubernetes: For advanced setups
```

---

## Feature Priority

### **Phase 1: MVP (Must Have)**
- ✅ User registration & login
- ✅ Training plan templates
- ✅ Workout logging (manual)
- ✅ Weekly view
- ✅ Progress charts
- ✅ Mobile apps (iOS & Android)
- ✅ Basic groups/messaging
- ✅ Docker deployment

**Timeline:** 6-9 months for team of 2-3 developers

### **Phase 2: Polish (Should Have)**
- ✅ Better UI/UX
- ✅ Performance optimization
- ✅ Extended documentation
- ✅ Mobile app refinement
- ✅ User feedback integration

**Timeline:** 2-3 months

### **Phase 3: Enhancements (Nice to Have)**
- 🔄 Strava import/sync
- 🔄 Weather integration
- 🔄 Advanced analytics
- 🔄 Injury prevention tips
- 🔄 Nutrition guides
- 🔄 Running form videos (YouTube embeds)

**Timeline:** 3-6 months

### **Phase 4: Advanced (Future)**
- 🔮 Lightweight ML plan optimization
- 🔮 Smartwatch integration (optional)
- 🔮 Plugin/extension system
- 🔮 Multiple language support
- 🔮 Offline mode enhancements

**Timeline:** 6-12 months

---

## Database Schema

```sql
users
  id, email, password_hash, name
  age, weight, height, ability_level
  created_at, updated_at

training_plans
  id, user_id, name, type (5k/10k/hm/marathon/custom)
  start_date, end_date, race_date
  target_distance, training_days_per_week
  status (active/completed/archived)

workout_templates
  id, plan_id, week_number, day_of_week
  type (easy/tempo/speed/long/rest)
  target_distance, target_pace
  description

logged_workouts
  id, user_id, workout_template_id
  date, actual_distance, actual_duration
  actual_pace, perceived_effort, notes
  completed (bool)

groups
  id, name, description, creator_id, created_at

group_members
  id, group_id, user_id, joined_at

messages
  id, sender_id, recipient_id, message, created_at, read

comments
  id, workout_id, user_id, comment_text, created_at

user_achievements
  id, user_id, badge_type, earned_at
```

---

## API Endpoints (RESTful)

```
AUTHENTICATION
  POST   /api/auth/register
  POST   /api/auth/login
  POST   /api/auth/logout
  POST   /api/auth/refresh-token

USER PROFILE
  GET    /api/users/me
  PUT    /api/users/me
  GET    /api/users/:id (public profile)

TRAINING PLANS
  GET    /api/plans (user's plans)
  POST   /api/plans (create new)
  GET    /api/plans/:id
  PUT    /api/plans/:id
  DELETE /api/plans/:id
  GET    /api/plans/templates (available templates)

WORKOUTS
  GET    /api/workouts (weekly, by date)
  POST   /api/workouts (log workout)
  PUT    /api/workouts/:id
  GET    /api/workouts/:id
  DELETE /api/workouts/:id

STATS & PROGRESS
  GET    /api/stats/summary (monthly totals)
  GET    /api/stats/chart-data (for graphs)
  GET    /api/stats/personal-records

GROUPS & COMMUNITY
  GET    /api/groups
  POST   /api/groups
  GET    /api/groups/:id/members
  POST   /api/groups/:id/join
  POST   /api/groups/:id/leave

MESSAGING & COMMENTS
  GET    /api/messages (inbox)
  POST   /api/messages (send)
  POST   /api/workouts/:id/comments
  GET    /api/workouts/:id/comments
```

All responses are JSON. Simple, predictable, documented.

---

## Mobile App Screens

### **Core Screens**

**1. Login / Register**
- Email and password
- Create account form
- Password reset option

**2. This Week** (Home Screen)
- 7-day calendar view
- Planned workouts for each day
- Quick "Log Workout" button
- Upcoming week indicator

**3. Log Workout**
- Distance input
- Duration input
- Average pace (calculated)
- Perceived effort slider (1-10)
- Notes field
- Submit button

**4. Progress**
- Monthly mileage chart (bar chart)
- Pace trend (line chart)
- Personal records list
- Streak counter
- Total distance lifetime

**5. My Plans**
- Current active plan
- Plan details and timeline
- Progress bar
- Switch/change plan option

**6. Community**
- List of groups user belongs to
- Activity feed from friends
- Leaderboards (optional)
- Join group dialog

**7. Profile & Settings**
- User stats summary
- Account settings
- Logout button

### **Optional Advanced Screens (Phase 2+)**
- Timer/stopwatch for active run
- Weather forecast for run days
- Detailed workout analysis
- Group management

---

## Self-Hosting Guide

### **System Requirements**

**Minimum:**
- 1 GB RAM
- 10 GB disk space
- 1 CPU core
- Ubuntu/Debian or similar Linux

**Recommended:**
- 2 GB RAM
- 50 GB disk space
- 2 CPU cores
- Static IP or dynamic DNS

### **Quick Start (Docker)**

```bash
# Clone the repository
git clone https://github.com/[username]/runtracker.git
cd runtracker

# Copy environment template
cp .env.example .env

# Edit .env with your settings
nano .env

# Start all services
docker-compose up -d

# Initialize database
docker-compose exec backend npm run migrate

# Create admin account
docker-compose exec backend npm run create-admin

# Access at https://yourdomain.com
```

### **Hosting Options**

**Option 1: Cloud VPS (Easiest)**
```
Cost: $5-20/month
Providers: DigitalOcean, Vultr, Linode, Hetzner
Setup: 30 minutes
Uptime: 99.9%+
Scalability: Easy
```

**Option 2: Home Server**
```
Cost: Electricity + internet
Setup: 1-2 hours (port forwarding, DNS)
Uptime: Depends on your setup
Scalability: Manual
Privacy: Maximum
```

**Option 3: Raspberry Pi**
```
Cost: $50-100 initial, minimal electricity
Setup: 2-3 hours
Performance: Limited (100 users max)
Great for: Small clubs, testing
```

**Option 4: Docker on NAS**
```
Cost: NAS price + electricity
Setup: 1-2 hours
Performance: Good
Great for: Self-hosted enthusiasts
```

---

## Development Roadmap

### **Phase 1: MVP (Months 1-9)**

**Months 1-2: Foundation**
- GitHub repo setup
- Backend architecture
- Database design
- API design

**Months 3-4: Core Backend**
- Authentication system
- User management
- Training plan engine
- Workout logging API
- Stats calculations

**Months 5-6: Mobile App**
- React Native project setup
- Core screens (login, home, log, progress)
- API integration
- Local data storage

**Months 7-8: Integration & Testing**
- Connect mobile to backend
- Full integration testing
- Bug fixes and refinement
- Docker configuration

**Month 9: Release**
- Final polish
- Documentation completion
- v1.0 release (beta)
- Community feedback

### **Phase 2: Polish (Months 10-12)**
- Performance optimization
- UI/UX improvements
- Extended documentation
- Community feedback integration
- v1.0 stable release

### **Phase 3: Features (Months 13-18)**
- Phase 2 features from roadmap
- Community-requested features
- v1.1, v1.2 releases

---

## Open Source Community

### **Project Structure**
```
runtracker/
├── backend/              (Node.js/Python API)
├── mobile/               (React Native app)
├── docs/                 (documentation)
├── docker-compose.yml    (deployment config)
├── LICENSE               (MIT)
├── README.md
├── CONTRIBUTING.md       (how to contribute)
└── CODE_OF_CONDUCT.md    (community guidelines)
```

### **GitHub Workflow**

**For Users:**
1. Fork the repository
2. Create a feature branch
3. Make changes
4. Submit pull request
5. Code review
6. Merge!

**For Issues:**
- Report bugs
- Suggest features
- Ask questions
- Discuss implementation

### **Community Channels**

**Discord/Slack**
- General discussion
- Help with setup
- Feature discussions
- Contributor coordination

**GitHub Discussions**
- Design decisions
- Q&A
- Announcements
- Long-form discussions

**GitHub Issues**
- Bug reports
- Feature requests
- Technical details
- Progress tracking

### **Contributing**

Everyone welcome to contribute:
- 👨‍💻 Code contributions (any level)
- 📝 Documentation improvements
- 🌍 Translations
- 🎨 UI/UX designs
- 🐛 Bug reports
- 💡 Feature suggestions
- 🤝 Help other users
- 📢 Spread the word

**Contributor Recognition**
- All contributors listed in README
- Shoutout in release notes
- Featured in monthly updates
- Community appreciation

---

## Security & Privacy

### **Core Principles**
- **No external servers** - Everything is self-hosted
- **No tracking** - Zero analytics, no external calls
- **No ads** - Clean, ad-free experience
- **Open audit** - All code is visible
- **User control** - You own your data

### **Security Practices**
- JWT authentication with short expiry
- bcrypt password hashing
- SQL injection prevention (parameterized queries)
- CORS protection
- HTTPS mandatory (Let's Encrypt free)
- Regular dependency updates
- Security audit before v1.0 release
- Responsible disclosure policy

### **Data Privacy**
- Minimal data collection
- No external API calls (except optional integrations)
- GDPR-friendly (you control deletion)
- Users own all their data
- No data sharing or selling

---

## Building the Community

### **Target Users**
- **Runners** who value privacy
- **Running clubs** wanting control
- **Coaches** managing athletes
- **Developers** interested in fitness tech
- **Self-hosted enthusiasts**
- **Open-source advocates**

### **Marketing (Organic)**
- GitHub stars and trending
- Running community forums
- Open-source communities
- Reddit (r/running, r/opensource)
- Word of mouth
- Blog posts about self-hosting
- Tech news sites covering open-source

### **Initial Adoption**
1. **Early adopters** - Tech-savvy runners
2. **Running clubs** - Self-host for members
3. **Coaches** - Manage athlete base
4. **Developers** - Contribute features
5. **Grassroots growth** - Community evangelists

### **Sustainability**
- Community contributions keep it alive
- Active maintainers (volunteers)
- No funding needed (truly free)
- Clear governance and roadmap
- Respectful, welcoming community

---

## Technical Considerations

### **What's Hard**
- Keeping it simple and maintainable
- Managing community contributions
- Backward compatibility
- Testing across devices
- Documentation quality

### **What's Easier Than Runna**
- No payment processing
- No customer support infrastructure
- No scaling to millions of users initially
- No complex ML/AI algorithms needed
- No premium features to manage

### **Avoiding Common Pitfalls**
- Clear code of conduct from start
- Good documentation before users arrive
- Consistent communication about roadmap
- Not taking on too much scope
- Honest about limitations
- Regular releases (even small ones)

---

## Success Metrics

### **Community Metrics**
- GitHub stars
- Number of contributors
- Pull requests merged
- Community members/Discord users
- Monthly active users
- Retention rate

### **Technical Metrics**
- API response time < 200ms
- 99.5% uptime
- Mobile app stability
- Test coverage > 80%
- Documentation completeness

### **Project Health**
- Issues resolved per month
- Response time to bug reports
- Community satisfaction (surveys)
- New features shipped
- Regular releases

---

## Example Deployment

### **For a Running Club**

```
1. One person handles server setup (1 hour)
   └─ Spins up $10/month VPS
   └─ Runs docker-compose up
   └─ Points club domain to it

2. Club members join app
   └─ Create accounts on their instance
   └─ Download iOS/Android app
   └─ Point to club's server URL

3. Coach creates group plans
   └─ Customize for club
   └─ Assign to members
   └─ Track progress on dashboard

4. No monthly fees
   └─ VPS: $120/year (one-time)
   └─ Runna equivalent: $1,200+/year for 10 members
   └─ Savings: $1,080+ first year
```

---

## Getting Started

### **For Developers Who Want to Build This**

1. **Form your team** (2-3 people minimum)
2. **Choose stack** (Node.js or Python)
3. **Create GitHub organization**
4. **Set up initial repos**
5. **Write initial documentation**
6. **Start coding Phase 1 features**
7. **Accept early contributors**
8. **Release v1.0 beta**
9. **Iterate based on feedback**
10. **Launch v1.0 public release**

### **For Users Who Want to Use This**

1. **Choose hosting option**
2. **Follow self-hosting guide**
3. **Deploy with Docker Compose**
4. **Create account on your instance**
5. **Download mobile app**
6. **Create training plan**
7. **Start logging workouts**
8. **Invite friends/club members**

---

## FAQ

**Q: Is this really free?**  
A: Yes, forever. MIT licensed. No costs ever. Only optional VPS if you don't self-host locally.

**Q: Can I modify it?**  
A: Yes! Full source code. MIT license allows modifications.

**Q: Will my data stay private?**  
A: Yes. Self-hosted on your server. No external calls or tracking.

**Q: How do I get support?**  
A: Community Discord, GitHub issues, and documentation.

**Q: Can I run this on my home internet?**  
A: Yes, with dynamic DNS. Or use a cheap VPS.

**Q: What if I'm not technical?**  
A: Wait for managed/simplified deployment options, or ask community for help.

**Q: Can my club use this?**  
A: Yes! Perfect for clubs. One person sets up, everyone connects.

**Q: What about smartwatch support?**  
A: Phase 3/4 enhancement. Not essential for MVP.

---

## Final Thoughts

This is a **pure community project**. No commercial interests. No monetization pressure. Just runners creating a tool other runners want to use.

By keeping it open-source and self-hosted, we create:
- **Freedom** - Users control their data
- **Privacy** - No tracking, no ads
- **Customization** - Anyone can modify it
- **Sustainability** - Community-driven, no business to fail
- **Trust** - Transparent, auditable code

The goal: A tool runners love, built by the community, for the community.

---

**License:** MIT - Free to use, modify, and distribute  
**Status:** Ready for development  
**Created:** June 27, 2026
