import OpenAI from 'openai';

function readSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : '';
}

export function getAIConfig(db) {
  const dbKey = readSetting(db, 'openai_api_key').trim();
  const dbProject = readSetting(db, 'openai_project_id').trim();
  const dbModel = readSetting(db, 'openai_model').trim();

  const apiKey = dbKey || (process.env.OPENAI_API_KEY || '').trim();
  const projectId = dbProject || (process.env.OPENAI_PROJECT_ID || '').trim();
  const model = dbModel || (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();

  const isPlaceholder = !apiKey || apiKey.includes('your_openai_api_key');

  return {
    apiKey: isPlaceholder ? '' : apiKey,
    projectId: projectId.includes('your_openai_project_id') ? '' : projectId,
    model,
    isConfigured: !isPlaceholder,
  };
}

export function maskSecret(secret) {
  if (!secret) return '';
  if (secret.length <= 12) return '****';
  return `${secret.slice(0, 7)}...${secret.slice(-4)}`;
}

export function getPublicAIConfig(db) {
  const cfg = getAIConfig(db);
  return {
    isConfigured: cfg.isConfigured,
    maskedKey: cfg.isConfigured ? maskSecret(cfg.apiKey) : '',
    projectId: cfg.projectId || '',
    model: cfg.model || 'gpt-4o-mini',
  };
}

function buildFinanceContextPayload(summary) {
  return {
    profile: {
      name: summary.profile.name,
      role: summary.profile.role_label,
      incomeMode: summary.profile.income_mode,
      monthlySalary: summary.income.monthlySalary,
      dailyIncomeTarget: summary.profile.daily_income_target,
      monthlySavingsGoal: summary.profile.savings_goal_monthly,
    },
    monthMetrics: {
      month: summary.month,
      daysInMonth: summary.daysInMonth,
      elapsedDays: summary.elapsedDays,
      actualIncomeToDate: summary.income.actualMonthlyIncome,
      workedDaysCount: summary.income.workedDaysCount,
      avgDailyEarnedOnWorkDays: summary.income.avgDailyEarned,
      highDayEarned: summary.income.highDayEarned,
      lowDayEarned: summary.income.lowDayEarned,
      totalFixedMonthly: summary.expenses.totalFixedMonthly,
      dailyFixedShare: summary.expenses.dailyFixedBurn,
      loggedDailyHabitSpendToDate: summary.expenses.loggedDailyHabitExpenses,
      loggedOneTimeSpendToDate: summary.expenses.loggedOneTimeExpenses,
      loggedVariableSpendToDate: summary.expenses.loggedMonthlyVariable,
      avgDailyHabitSpend: summary.expenses.avgDailyVariableOnActiveDays,
      projectedMonthlyIncome: summary.projections.projectedMonthlyIncome,
      projectedMonthlyOutflow: summary.projections.projectedMonthlyOutflow,
      projectedMonthlySurplusOrDeficit: summary.projections.projectedMonthlySurplus,
      safeDailyVariableLimit: summary.dailyTargets.safeDailyVariableLimit,
      gigDailyBreakEvenTarget: summary.dailyTargets.gigDailyBreakEven,
    },
    fixedBills: summary.fixedExpenses
      .filter((f) => Number(f.is_active) === 1)
      .map((f) => ({ title: f.title, category: f.category, monthlyAmount: f.monthly_amount })),
    expenseByCategoryToDate: summary.expenseByCategory,
    outsideFoodAvgDaily: summary.foodAnalysis.avgDailyOutsideFood,
    outsideFoodMonthlyProjected: summary.foodAnalysis.outsideFoodMonthlyProjected,
    activeAlerts: summary.alerts.map((a) => ({ severity: a.severity, title: a.title })),
  };
}

function buildFallbackPlan(summary, reasonNote = '') {
  const deficit = Math.max(0, -summary.projections.projectedMonthlySurplus);
  const potentialTotal = summary.ruleBasedSuggestions.reduce(
    (sum, s) => sum + Number(s.estimatedMonthlySavings || 0),
    0
  );

  return {
    source: 'smart-rules',
    model: 'built-in-analyzer',
    generatedAt: new Date().toISOString(),
    fallbackReason: reasonNote,
    headline:
      deficit > 0
        ? `Projected deficit of ₹${deficit.toLocaleString('en-IN')}/month — cutting outside food and transport rent can flip this into savings.`
        : `You are projected to stay positive by ₹${summary.projections.projectedMonthlySurplus.toLocaleString('en-IN')}/month. Here is how to boost savings further.`,
    urgency: deficit > 2000 ? 'critical' : deficit > 0 ? 'moderate' : 'healthy',
    dailyActionTarget:
      summary.profile.income_mode === 'salaried'
        ? `Keep daily food & variable spend under ₹${Math.max(80, summary.dailyTargets.safeDailyVariableLimit || 100)}/day and review fixed commitments.`
        : `Target ₹${summary.dailyTargets.gigDailyBreakEven}/day in earnings while cutting daily outside food below ₹120/day.`,
    monthlyPotentialSavings: potentialTotal,
    recommendations: summary.ruleBasedSuggestions.map((s) => ({
      title: s.title,
      category: s.category,
      monthlySavings: s.estimatedMonthlySavings,
      difficulty: s.priority === 'high' ? 'Medium' : 'Easy',
      explanation: s.reason,
      actionSteps: s.actionStep,
    })),
    sevenDayChallenge: [
      'Cook dinner at home for the next 5 nights instead of ordering/buying ₹100 outside meals (saves ~₹300+ immediately).',
      'Carry homemade tea/snacks or fruit during work hours to stop daily ₹60–₹100 tiffin & evening snack leaks.',
      'Log every rupee spent and earned before sleeping so red overspend days are spotted early.',
    ],
  };
}

function createOpenAIClient(cfg) {
  const options = { apiKey: cfg.apiKey };
  if (cfg.projectId) {
    options.project = cfg.projectId;
  }
  return new OpenAI(options);
}

const LANGUAGE_PROMPTS = {
  en_hi: 'Respond bilingually in clear English + Hindi (mix helpful Hindi translations/explanations alongside English so both languages are easy to follow).',
  en: 'Respond in clear, simple English.',
  hi: 'Respond in simple, everyday Hindi (Devanagari script), keeping ₹ amounts and familiar terms like Rent, Loan, Tiffin easy to read.',
  hinglish: 'Respond in conversational Hinglish (Hindi written in English/Roman letters).',
  bn: 'Respond in simple, natural Bengali (বাংলা script) with ₹ amounts.',
  mr: 'Respond in simple, natural Marathi (मराठी script) with ₹ amounts.',
  ta: 'Respond in simple, natural Tamil (தமிழ் script) with ₹ amounts.',
  te: 'Respond in simple, natural Telugu (తెలుగు script) with ₹ amounts.',
  or: 'Respond in simple, natural Odia (ଓଡ଼ିଆ script) with ₹ amounts.',
};

function getLanguageRule(language) {
  return LANGUAGE_PROMPTS[language] || LANGUAGE_PROMPTS.en_hi;
}

export async function generateAutoSavingsPlan(db, summary, language = 'en_hi') {
  const cfg = getAIConfig(db);
  if (!cfg.isConfigured) {
    return buildFallbackPlan(
      summary,
      'OpenAI API key not configured yet — showing instant built-in financial analysis.'
    );
  }

  const client = createOpenAIClient(cfg);
  const contextPayload = buildFinanceContextPayload(summary);
  const langRule = getLanguageRule(language);

  const systemPrompt = `You are BachatBrain AI, a practical, numbers-first Indian personal finance & savings coach.
You help salaried workers and gig delivery partners (like Swiggy/Zomato riders) stop monthly deficits and build real savings in INR (₹).
Language instruction: ${langRule}
Analyze the user's exact numbers and respond strictly as valid JSON (keep JSON property keys in English, write all string values in the requested language) with this schema:
{
  "headline": "string (1 crisp sentence summarizing their surplus/deficit and top lever in ₹)",
  "urgency": "critical" | "moderate" | "healthy",
  "dailyActionTarget": "string (exact ₹/day food spend limit and/or daily income target)",
  "monthlyPotentialSavings": number,
  "recommendations": [
    {
      "title": "string",
      "category": "string",
      "monthlySavings": number,
      "difficulty": "Easy" | "Medium" | "Structural",
      "explanation": "string (reference their actual ₹ numbers)",
      "actionSteps": "string (practical step-by-step action for India context)"
    }
  ],
  "sevenDayChallenge": ["string", "string", "string"]
}
Be realistic, specific, empathetic, and never invent fake numbers not implied by their data.`;

  try {
    const completion = await client.chat.completions.create({
      model: cfg.model || 'gpt-4o-mini',
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Analyze this profile and generate a concrete cost-reduction and savings plan:\n${JSON.stringify(
            contextPayload,
            null,
            2
          )}`,
        },
      ],
    });

    const raw = completion.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(raw);

    return {
      source: 'openai',
      model: cfg.model || 'gpt-4o-mini',
      generatedAt: new Date().toISOString(),
      fallbackReason: '',
      headline: parsed.headline || 'Personalized AI Savings Plan Ready',
      urgency: ['critical', 'moderate', 'healthy'].includes(parsed.urgency)
        ? parsed.urgency
        : 'moderate',
      dailyActionTarget: parsed.dailyActionTarget || '',
      monthlyPotentialSavings: Number(parsed.monthlyPotentialSavings || 0),
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      sevenDayChallenge: Array.isArray(parsed.sevenDayChallenge) ? parsed.sevenDayChallenge : [],
    };
  } catch (err) {
    return buildFallbackPlan(
      summary,
      `OpenAI fallback active (${err?.status || err?.code || 'API notice'}: ${err?.message || 'Unable to reach OpenAI right now'}).`
    );
  }
}

function buildFallbackChatReply(summary, userMessage) {
  const q = userMessage.toLowerCase();
  const deficit = Math.max(0, -summary.projections.projectedMonthlySurplus);
  const topSugs = summary.ruleBasedSuggestions.slice(0, 3);

  const lines = [];
  if (q.includes('food') || q.includes('cook') || q.includes('tiffin') || q.includes('lunch') || q.includes('dinner')) {
    lines.push(
      `Right now your outside fooding averages ₹${summary.foodAnalysis.avgDailyOutsideFood}/day (~₹${summary.foodAnalysis.outsideFoodMonthlyProjected.toLocaleString('en-IN')}/month).`
    );
    lines.push(
      `If you cook dinner + morning tiffin at home and keep lunch simple, you can cut daily food spend from ~₹${summary.foodAnalysis.avgDailyOutsideFood} to ~₹110/day — saving roughly ₹${Math.max(1500, Math.round((summary.foodAnalysis.avgDailyOutsideFood - 110) * 30)).toLocaleString('en-IN')}/month.`
    );
  } else if (q.includes('scooty') || q.includes('loan') || q.includes('rent') || q.includes('fixed')) {
    lines.push(
      `Your active fixed bills total ₹${summary.expenses.totalFixedMonthly.toLocaleString('en-IN')}/month (₹${summary.expenses.dailyFixedBurn}/day).`
    );
    lines.push(
      `Because fixed commitments are high relative to income, reducing Scooty/Bike rent or restructuring Loan EMI creates the fastest structural relief.`
    );
  } else {
    lines.push(
      deficit > 0
        ? `Based on your live numbers, you face a projected deficit of ₹${deficit.toLocaleString('en-IN')}/month (Income ₹${summary.projections.projectedMonthlyIncome.toLocaleString('en-IN')} vs Outflow ₹${summary.projections.projectedMonthlyOutflow.toLocaleString('en-IN')}).`
        : `Your projected surplus is ₹${summary.projections.projectedMonthlySurplus.toLocaleString('en-IN')}/month against a ₹${summary.profile.savings_goal_monthly.toLocaleString('en-IN')} goal.`
    );
  }

  if (topSugs.length > 0) {
    lines.push('\nTop actions right now:');
    topSugs.forEach((s, idx) => {
      lines.push(`${idx + 1}. **${s.title}** (${s.impactLabel}): ${s.actionStep}`);
    });
  }

  return {
    source: 'smart-rules',
    reply: lines.join('\n'),
  };
}

export async function askSavingsBrain(db, summary, userMessage, recentChat = [], language = 'en_hi') {
  const cfg = getAIConfig(db);
  if (!cfg.isConfigured) {
    return buildFallbackChatReply(summary, userMessage);
  }

  const client = createOpenAIClient(cfg);
  const contextPayload = buildFinanceContextPayload(summary);
  const langRule = getLanguageRule(language);

  const systemPrompt = `You are BachatBrain AI, an intelligent, numbers-first personal cashflow & savings advisor for users in India (currency ₹ INR).
Language instruction: ${langRule}
CRITICAL QUALITY RULES:
1. NEVER reply with generic textbook filler (e.g. do NOT write "Budgeting Tips: Suggestions to reduce your spending" or "Let me know what area you need help with!").
2. ALWAYS reference the user's exact numbers from the LIVE FINANCIAL SNAPSHOT below (their actual ₹ income, high vs low days if gig worker, fixed bills, daily recurring spend vs one-time purchases, and current surplus/deficit).
3. Give a direct diagnosis + 3 to 5 concrete, realistic action steps with ₹ savings estimates (e.g. home cooking vs tiffin/dinner, controlling one-time impulses, buffering high-earning gig days for slow days, reducing scooty rent/loan).
4. Format cleanly using bold (**important metric**) and clean numbered/bulleted lists so the UI formats it nicely.

LIVE FINANCIAL SNAPSHOT:
${JSON.stringify(contextPayload, null, 2)}`;

  const messages = [
    { role: 'system', content: systemPrompt },
    ...recentChat.slice(-8).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    })),
    { role: 'user', content: userMessage },
  ];

  try {
    const completion = await client.chat.completions.create({
      model: cfg.model || 'gpt-4o-mini',
      temperature: 0.5,
      max_tokens: 700,
      messages,
    });

    const reply =
      completion.choices?.[0]?.message?.content?.trim() ||
      'Unable to generate a response right now.';

    return {
      source: 'openai',
      model: cfg.model || 'gpt-4o-mini',
      reply,
    };
  } catch (err) {
    const fallback = buildFallbackChatReply(summary, userMessage);
    return {
      ...fallback,
      fallbackReason: err?.message || 'OpenAI error',
    };
  }
}
