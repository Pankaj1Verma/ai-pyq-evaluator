export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server par API Key set nahi hai.' });
  }

  try {
    const {
      questionTab,
      question,
      questionBase64,
      questionMimeType,
      maxMarks,
      rubric,
      answerTab,
      textAnswer,
      answerBase64,
      answerMimeType
    } = req.body;

    const prompt = `You are a strict university exam evaluator.
Maximum Marks: ${maxMarks}
${rubric ? `Marking Scheme / Key Points: ${rubric}` : ''}

Instructions:
1. First, carefully read the Question (provided either as text, an image, or a PDF).
2. Next, carefully read the Student's Answer (provided either as typed text, a handwritten photo, or a PDF).
3. Evaluate the student's answer accurately against the question and marking scheme.

Return ONLY a valid JSON object matching this exact schema:
{
  "score": number,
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
      parts.push({ text: 'The Question is provided in the following attached file:' });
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
