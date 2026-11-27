import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Search, Target, Lightbulb, TrendingUp, CheckCircle, AlertCircle, Zap } from 'lucide-react';

interface SEOAnalysis {
  score: number;
  issues: string[];
  suggestions: string[];
  keywords: string[];
  readabilityScore: number;
}

interface SEOToolsProps {
  title: string;
  content: string;
  excerpt?: string;
  onSuggestionApply?: (field: string, value: string) => void;
}

const SEOTools: React.FC<SEOToolsProps> = ({ title, content, excerpt = '', onSuggestionApply }) => {
  const [analysis, setAnalysis] = useState<SEOAnalysis | null>(null);
  const [targetKeyword, setTargetKeyword] = useState('');
  const [metaDescription, setMetaDescription] = useState(excerpt);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const { toast } = useToast();

  const analyzeContent = useCallback(() => {
    setIsAnalyzing(true);

    // Simulate SEO analysis (in a real app, this would call an API)
    setTimeout(() => {
      const wordCount = content.split(' ').length;
      const titleLength = title.length;
      const hasTargetKeyword = targetKeyword
        ? title.toLowerCase().includes(targetKeyword.toLowerCase())
        : false;

      const issues: string[] = [];
      const suggestions: string[] = [];

      // Title analysis
      if (titleLength < 30) {
        issues.push('Title is too short (recommended: 30-60 characters)');
        suggestions.push('Expand your title to include more descriptive keywords');
      } else if (titleLength > 60) {
        issues.push('Title is too long (recommended: 30-60 characters)');
        suggestions.push('Shorten your title to improve search result display');
      }

      // Content analysis
      if (wordCount < 300) {
        issues.push('Content is too short (recommended: 300+ words)');
        suggestions.push('Add more detailed content to improve SEO value');
      }

      // Keyword analysis
      if (targetKeyword && !hasTargetKeyword) {
        issues.push('Target keyword not found in title');
        suggestions.push(`Include "${targetKeyword}" in your title for better SEO`);
      }

      // Meta description
      if (!metaDescription || metaDescription.length < 120) {
        issues.push('Meta description is missing or too short');
        suggestions.push('Add a compelling 120-160 character meta description');
      }

      // Readability
      const avgWordsPerSentence = wordCount / (content.split('.').length || 1);
      const readabilityScore = Math.max(0, Math.min(100, 100 - (avgWordsPerSentence - 15) * 2));

      if (readabilityScore < 60) {
        suggestions.push('Use shorter sentences to improve readability');
      }

      // Extract potential keywords
      const words = content.toLowerCase().match(/\b\w{4,}\b/g) || [];
      const wordFreq: Record<string, number> = {};
      words.forEach((word) => {
        wordFreq[word] = (wordFreq[word] || 0) + 1;
      });

      const keywords = Object.entries(wordFreq)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 10)
        .map(([word]) => word);

      const score = Math.max(0, 100 - issues.length * 15);

      setAnalysis({
        score,
        issues,
        suggestions,
        keywords,
        readabilityScore: Math.round(readabilityScore),
      });

      setIsAnalyzing(false);
    }, 1000);
  }, [content, title, targetKeyword, metaDescription]);

  useEffect(() => {
    if (title && content) {
      analyzeContent();
    }
  }, [title, content, analyzeContent]);

  const getScoreIcon = (score: number) => {
    if (score >= 80) return <CheckCircle className="h-5 w-5 text-green-600" />;
    if (score >= 60) return <AlertCircle className="h-5 w-5 text-yellow-600" />;
    return <AlertCircle className="h-5 w-5 text-red-600" />;
  };

  const applySuggestion = (suggestion: string) => {
    if (!onSuggestionApply) return;

    if (suggestion.includes('title')) {
      const newTitle = targetKeyword ? `${targetKeyword} - ${title}` : title;
      onSuggestionApply('title', newTitle);
    } else if (suggestion.includes('meta description')) {
      const newDescription = `Learn about ${targetKeyword || 'this topic'} and discover ${title.toLowerCase()}. Get expert insights and practical tips.`;
      setMetaDescription(newDescription);
      onSuggestionApply('excerpt', newDescription);
    }

    toast({
      title: 'Suggestion Applied',
      description: 'The content has been updated based on the SEO suggestion.',
    });
  };

  return (
    <div className="space-y-6">
      {/* SEO Score */}
      {analysis && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {getScoreIcon(analysis.score)}
              SEO Score: {analysis.score}/100
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all duration-300 ${
                    analysis.score >= 80
                      ? 'bg-green-500'
                      : analysis.score >= 60
                        ? 'bg-yellow-500'
                        : 'bg-red-500'
                  }`}
                  style={{ width: `${analysis.score}%` }}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                Readability Score: {analysis.readabilityScore}%
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Target Keyword */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Target Keyword
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            placeholder="Enter your target keyword..."
            value={targetKeyword}
            onChange={(e) => setTargetKeyword(e.target.value)}
          />
          <p className="text-sm text-muted-foreground mt-2">
            Choose a keyword you want this content to rank for
          </p>
        </CardContent>
      </Card>

      {/* Meta Description */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Meta Description
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            placeholder="Write a compelling meta description..."
            value={metaDescription}
            onChange={(e) => setMetaDescription(e.target.value)}
            rows={3}
          />
          <div className="flex justify-between text-sm text-muted-foreground mt-2">
            <span>Characters: {metaDescription.length}</span>
            <span className={metaDescription.length > 160 ? 'text-red-500' : ''}>
              Recommended: 120-160 characters
            </span>
          </div>
        </CardContent>
      </Card>

      {analysis && (
        <>
          {/* Issues */}
          {analysis.issues.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-red-600">
                  <AlertCircle className="h-5 w-5" />
                  Issues to Fix
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analysis.issues.map((issue, index) => (
                    <div key={index} className="flex items-start gap-2 p-2 bg-red-50 rounded">
                      <AlertCircle className="h-4 w-4 text-red-500 mt-0.5" />
                      <span className="text-sm">{issue}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Suggestions */}
          {analysis.suggestions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lightbulb className="h-5 w-5" />
                  SEO Suggestions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {analysis.suggestions.map((suggestion, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-blue-50 rounded"
                    >
                      <div className="flex items-start gap-2">
                        <Lightbulb className="h-4 w-4 text-blue-500 mt-0.5" />
                        <span className="text-sm">{suggestion}</span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => applySuggestion(suggestion)}
                      >
                        <Zap className="h-3 w-3 mr-1" />
                        Apply
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Keywords */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Detected Keywords
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {analysis.keywords.map((keyword, index) => (
                  <Badge
                    key={index}
                    variant="outline"
                    className="cursor-pointer hover:bg-primary hover:text-primary-foreground"
                    onClick={() => setTargetKeyword(keyword)}
                  >
                    {keyword}
                  </Badge>
                ))}
              </div>
              <p className="text-sm text-muted-foreground mt-2">
                Click on a keyword to set it as your target keyword
              </p>
            </CardContent>
          </Card>
        </>
      )}

      {/* Analyze Button */}
      <Button
        onClick={analyzeContent}
        disabled={isAnalyzing || !title || !content}
        className="w-full"
      >
        {isAnalyzing ? (
          <>
            <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
            Analyzing...
          </>
        ) : (
          <>
            <Search className="h-4 w-4 mr-2" />
            Analyze SEO
          </>
        )}
      </Button>
    </div>
  );
};

export default SEOTools;
