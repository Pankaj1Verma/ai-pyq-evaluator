export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server API key is not configured.' });
  }

  try {
    const {
      questionTab,
      question,
      questionBase64,
      questionMimeType,
      questionNo,
      maxMarks,
      rubric,
      answerTab,
      textAnswer,
      answerBase64,
      answerMimeType
    } = req.body || {};

    // Basic payload guard for oversized base64 attachments
    const qSize = typeof questionBase64 === 'string' ? questionBase64.length : 0;
    const aSize = typeof answerBase64 === 'string' ? answerBase64.length : 0;
    if (qSize + aSize > 5_500_000) {
      return res.status(413).json({
        error: 'Attached PDF/photo payload is too large for serverless processing. Upload smaller or fewer pages.'
      });
    }

    const marksInstruction = maxMarks
      ? `Maximum Marks (Fixed by User): ${maxMarks}`
      : `Maximum Marks: AUTO-DETECT directly from the Question Paper (e.g., 2, 5, 7, 10 marks written next to each question). If marks are not printed anywhere, assume 5 marks per question.`;

    const questionFilterInstruction = questionNo
      ? `Focus ONLY on Question "${questionNo}" from the Question Paper and evaluate the student's answer for it.`
      : `Match every question attempted in the Student's Answer with the corresponding question and its printed marks in the Question Paper.`;

    const prompt = `You are a strict university exam evaluator.
${marksInstruction}
${questionFilterInstruction}
${rubric ? `Marking Scheme / Key Points: ${rubric}` : ''}

Instructions:
1. Carefully read the Question / Question Paper (provided as text, image, or PDF).
2. Carefully read the Student's Answer (provided as typed text, handwritten photo, or PDF).
3. Evaluate each attempted question accurately against its specific max marks and calculate the final total.

Return ONLY a valid JSON object matching this exact schema:
{
  "total_score": number,
  "total_max_marks": number,
  "breakdown": [
    {
      "question_label": "Q1 (or Question title)",
      "score": number,
      "max_marks": number,
      "remarks": "1-line reason for marks awarded/deducted"
    }
  ],
  "strengths": ["string", "string"],
  "missing_points": ["string", "string"],
  "improvement_tips": "string",
  "model_answer": "string"
}`;

    const parts = [{ text: prompt }];

    if (questionTab === 'text') {
      parts.push({ text: `Question:\n${question || ''}` });
    } else if (questionBase64 && questionMimeType) {
      parts.push({ text: 'The Question / Question Paper is provided in the following attached file:' });
      parts.push({
        inlineData: {
          mimeType: questionMimeType,
          data: questionBase64
        }
      });
    }

    if (answerTab === 'text') {
      parts.push({ text: `Student's Typed Answer:\n${textAnswer || ''}` });
    } else if (answerBase64 && answerMimeType) {
      parts.push({ text: "The Student's Answer is provided in the following attached file:" });
      parts.push({
        inlineData: {
          mimeType: answerMimeType,
          data: answerBase64
        }
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    let response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseMimeType: 'application/json'
            }
          })
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      return res.status(502).json({ error: 'Invalid response format received from Gemini API.' });
    }

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed.'
      });
    }

    const modelText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!modelText) {
      return res.status(502).json({ error: 'Gemini returned an empty evaluation response.' });
    }

    let result;
    try {
      result = JSON.parse(modelText);
    } catch {
      return res.status(502).json({ error: 'Failed to parse structured JSON evaluation from Gemini.' });
    }

    return res.status(200).json(result);
  } catch (err) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({
        error: 'Evaluation timed out. Try a smaller PDF or specify fewer Question Numbers.'
      });
    }
    return res.status(500).json({ error: err?.message || 'Unexpected server error.' });
  }
}
