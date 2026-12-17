'use client';

import React, { useRef, useState } from 'react';
import { useFormContext } from '@/context/FormContext';
import { CreditCard, ArrowLeft, ShieldCheck, Upload, CheckCircle2 } from 'lucide-react';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

export const PaymentStep: React.FC = () => {
  const { formData, setCurrentStep, submitPaymentProof } = useFormContext();
  const { applicantCategory, personalInfo, programType } = formData;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const isLocal = applicantCategory === 'Local Applicant';
  const feeAmount = isLocal ? 'GHS 150' : 'USD 15';

  const env = {
    accountName: process.env.NEXT_PUBLIC_PAY_ACCOUNT_NAME,
    bank: process.env.NEXT_PUBLIC_PAY_BANK_NAME,
    accountNumber: process.env.NEXT_PUBLIC_PAY_ACCOUNT_NUMBER,
    momoNumber: process.env.NEXT_PUBLIC_PAY_MOMO_NUMBER,
    momoName: process.env.NEXT_PUBLIC_PAY_MOMO_NAME,
    intl: process.env.NEXT_PUBLIC_PAY_INTL_INSTRUCTIONS,
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPaymentError('');
    const f = e.target.files?.[0] || null;
    if (preview) URL.revokeObjectURL(preview);
    if (!f) {
      setFile(null);
      setPreview(null);
      return;
    }
    if (!ALLOWED.includes(f.type)) {
      setPaymentError('Only PNG, JPG or WEBP screenshots are accepted.');
      setFile(null);
      setPreview(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      setPaymentError('Screenshot is too large (maximum 5 MB).');
      setFile(null);
      setPreview(null);
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleSubmit = async () => {
    if (!file) {
      setPaymentError('Please upload a screenshot of your payment.');
      return;
    }
    setIsProcessing(true);
    setPaymentError('');
    const err = await submitPaymentProof(file, reference);
    if (err) {
      setPaymentError(err);
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0B1D3A] text-[#ffffff] p-5 rounded-lg shadow">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-widest text-[#C59B27] font-semibold">Step 3 of 4</span>
            <h2 className="text-lg font-bold">Application Fee Payment</h2>
          </div>
          <CreditCard className="w-7 h-7 text-[#C59B27]" />
        </div>
        <p className="text-xs text-slate-300 mt-1">
          Pay the fee using the details below, then upload a screenshot of your payment confirmation.
        </p>
      </div>

      <div className="bg-[#ffffff] border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B1D3A]">Payment Overview</h3>

        {paymentError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-600 font-medium">
            {paymentError}
          </div>
        )}

        <div className="bg-slate-50 p-4 rounded-md border border-slate-200 space-y-2 text-xs">
          <div className="flex justify-between text-gray-600">
            <span>Applicant Name:</span>
            <span className="font-semibold text-gray-800">
              {personalInfo.firstName} {personalInfo.surname}
            </span>
          </div>
          <div className="flex justify-between text-gray-600">
            <span>Selected Program:</span>
            <span className="font-semibold text-gray-800">{programType}</span>
          </div>
          <div className="flex justify-between text-gray-600">
            <span>Category:</span>
            <span className="font-semibold text-gray-800">{applicantCategory}</span>
          </div>
          <div className="pt-2 border-t border-gray-200 flex justify-between items-center">
            <span className="font-bold text-gray-800 text-sm">Total Fee Payable:</span>
            <span className="text-lg font-black text-emerald-700 bg-emerald-100 px-3 py-1 rounded border border-emerald-300">
              {feeAmount}
            </span>
          </div>
        </div>

        {/* Where to pay */}
        <div className="bg-blue-50 border border-blue-200 rounded-md p-4 text-xs space-y-1.5 text-blue-900">
          <div className="font-bold">How to pay</div>
          {isLocal ? (
            <>
              {env.bank || env.accountNumber ? (
                <p>
                  Bank transfer: <b>{env.bank}</b> · Account Name: <b>{env.accountName}</b> · Account No:{' '}
                  <b>{env.accountNumber}</b>
                </p>
              ) : null}
              {env.momoNumber ? (
                <p>
                  Mobile Money: <b>{env.momoNumber}</b> ({env.momoName})
                </p>
              ) : null}
              {!env.bank && !env.accountNumber && !env.momoNumber && (
                <p className="text-red-700">Payment details have not been configured. Please contact the administrator.</p>
              )}
            </>
          ) : (
            <p>{env.intl || 'International payment details have not been configured. Please contact the administrator.'}</p>
          )}
          <p className="text-blue-800">
            Use your full name as the payment reference. Your application number will be issued after you submit your
            proof, and your payment will be confirmed by an administrator.
          </p>
        </div>

        {/* Upload */}
        <div className="space-y-2 text-xs">
          <label className="font-bold text-gray-800 block">Upload payment screenshot *</label>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={onFileChange}
            className="block w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:bg-[#0B1D3A] file:text-white file:font-semibold"
          />
          <p className="text-[11px] text-gray-500">PNG, JPG or WEBP · max 5 MB</p>
          {preview && (
            <img src={preview} alt="Payment screenshot preview" className="max-h-64 rounded border border-gray-200" />
          )}
          <label className="font-bold text-gray-800 block pt-2">Transaction ID / reference (optional)</label>
          <input
            type="text"
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-xs"
            placeholder="e.g. MoMo transaction ID"
          />
        </div>

        <div className="flex items-center justify-center gap-1 pt-2 text-gray-500 text-xs">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0B1D3A]" />
          <span>Your screenshot is stored privately and only visible to authorised administrators.</span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={() => setCurrentStep('review')}
          className="w-full sm:w-1/3 bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold py-3 px-4 rounded-md transition-all flex items-center justify-center gap-2 text-xs uppercase"
        >
          <ArrowLeft className="w-4 h-4" /> Review Data
        </button>

        <button
          type="button"
          disabled={isProcessing || !file}
          onClick={handleSubmit}
          className="w-full sm:w-2/3 bg-emerald-700 hover:bg-emerald-800 text-[#ffffff] font-bold py-3.5 px-6 rounded-md shadow-md transition-all flex items-center justify-center gap-2 text-sm uppercase tracking-wider disabled:opacity-50"
        >
          {isProcessing ? (
            <span className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Uploading...
            </span>
          ) : (
            <>
              <Upload className="w-5 h-5" />
              <span>Submit Application ({feeAmount})</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
