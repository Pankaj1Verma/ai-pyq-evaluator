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
    } = req.body;

    const marksInstruction = maxMarks
      ? `Maximum Marks (Fixed by User): ${maxMarks}`
      : `Maximum Marks: AUTO-DETECT directly from the Question Paper (e.g., 2, 5, 7, 10 marks written next to each question). If marks are not printed anywhere, assume 5 marks per question.`;

    const questionFilterInstruction = questionNo
      ? `Focus ONLY on Question "${questionNo}" from the Question Paper and evaluate the student's answer for it.`
      : `Match every question attempted in the Student's Answer with the corresponding question and its printed marks in the Question Paper.`;

    const prompt = `You are a strict university exam evaluator.
${marksInstruction}
${questionFilterInstruction}
${rubric ? `Marking Scheme / Key Points: \${rubric}` : ''}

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

    // 1. Add Question (Text, Image, or PDF)
    if (questionTab === 'text') {
      parts.push({ text: `Question:\n${question}` });
    } else {
      parts.push({ text: 'The Question / Question Paper is provided in the following attached file:' });
      parts.push({
        inlineData: {
          mimeType: questionMimeType,
          data: questionBase64
        }
      });
    }

    // 2. Add Student Answer (Text, Image, or PDF)
    if (answerTab === 'text') {
      parts.push({ text: `Student's Typed Answer:\n${textAnswer}` });
    } else {
      parts.push({ text: "The Student's Answer is provided in the following attached file:" });
      parts.push({
        inlineData: {
          mimeType: answerMimeType,
          data: answerBase64
        }
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Gemini API failed.' });
    }

    const rawJson = data.candidates[0].content.parts[0].text;
    const result = JSON.parse(rawJson);
    return res.status(200).json(result);

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
