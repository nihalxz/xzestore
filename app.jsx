const { useState, useEffect } = React;

// --- Firebase Configuration ---
const firebaseConfig = {
  apiKey: "AIzaSyAmbA3lod35ahzKlFTXv6V9Hpe-COXCwao",
  authDomain: "xze-store.firebaseapp.com",
  projectId: "xze-store",
  storageBucket: "xze-store.firebasestorage.app",
  messagingSenderId: "783383415530",
  appId: "1:783383415530:web:3ef1d962ce0e9f276fe593",
  measurementId: "G-0TRZVM00DZ"
};

// Initialize Firebase
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();

// Safe Meta Pixel event tracker
const trackPixelEvent = (eventName, params = {}) => {
    try {
        if (typeof window.fbq === 'function') {
            window.fbq('track', eventName, params);
        }
    } catch (e) {}
};

// Safe Fast Icon Component (direct SVG rendering for zero UI lag)
const Icon = ({ name, size = 18, className = "", style = {}, fill = "none", stroke = "currentColor", onClick }) => {
    let iconHtml;
    if (window.lucide && window.lucide.icons && window.lucide.icons[name]) {
        iconHtml = window.lucide.icons[name].toSvg({
            width: size,
            height: size,
            fill: fill,
            stroke: stroke,
            class: className
        });
    } else {
        iconHtml = `<i data-lucide="${name}" width="${size}" height="${size}" fill="${fill}" stroke="${stroke}"></i>`;
    }
    return (
        <span
            className={className}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: onClick ? 'pointer' : 'inherit', ...style }}
            dangerouslySetInnerHTML={{ __html: iconHtml }}
            onClick={onClick}
        />
    );
};

const App = () => {
    // Read URL search params synchronously on startup
    const initialUrlParam = (() => {
        try {
            return new URLSearchParams(window.location.search).get('product');
        } catch(e) {
            return null;
        }
    })();

    // Read cached products synchronously for zero-lag instant render
    const cachedProductsInitial = (() => {
        try {
            const cached = localStorage.getItem("expoz_products_cache");
            if (cached) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch(e) {}
        return null;
    })();

    const initialMatchedProduct = (() => {
        if (initialUrlParam && cachedProductsInitial) {
            return cachedProductsInitial.find(p => String(p.id) === String(initialUrlParam)) || null;
        }
        return null;
    })();

    // ---- State Management ----
    const [cart, setCart] = useState(() => {
        try {
            const savedCart = localStorage.getItem("expoz_cart");
            return savedCart ? JSON.parse(savedCart) : [];
        } catch(e) {
            return [];
        }
    });
    const [toastMsg, setToastMsg] = useState("");
    const [currentView, setCurrentView] = useState(() => initialUrlParam ? "product" : "store");
    const [checkoutMode, setCheckoutMode] = useState("single");
    const [isMenuOpen, setIsMenuOpen] = useState(false);

    // Auth State
    const [currentUser, setCurrentUser] = useState(() => {
        try {
            const savedUser = localStorage.getItem("expoz_user");
            return savedUser ? JSON.parse(savedUser) : null;
        } catch(e) {
            return null;
        }
    });

    // Database State (Products)
    const [products, setProducts] = useState(cachedProductsInitial);
    const [selectedProduct, setSelectedProduct] = useState(initialMatchedProduct);
    const [currentImageIndex, setCurrentImageIndex] = useState(0);

    // Form states
    const [authEmail, setAuthEmail] = useState("");
    const [authPassword, setAuthPassword] = useState("");

    const [newProduct, setNewProduct] = useState({
        title: "", price: "", mrp: "", wholesalePrice: "", image: "", images: [], description: "", category: "Fashion"
    });
    const [editingProductId, setEditingProductId] = useState(null);
    const [isSavingProduct, setIsSavingProduct] = useState(false);
    const [isUploadingImage, setIsUploadingImage] = useState(false);

    const [orderFormData, setOrderFormData] = useState({
        name: '', phone: '', email: '', address1: '', address2: '', landmark: '', pincode: '', city: '', state: ''
    });

    const [productReviews, setProductReviews] = useState(null);
    const [newReview, setNewReview] = useState({ rating: 0, comment: "", photos: [], userName: "" });
    const [hoverRating, setHoverRating] = useState(0);
    const [isSubmittingReview, setIsSubmittingReview] = useState(false);
    const [canUserReview, setCanUserReview] = useState(false);
    const [reviewReturnView, setReviewReturnView] = useState('product');
    const [orderId, setOrderId] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Address Book State
    const [savedAddresses, setSavedAddresses] = useState([]);
    const [selectedAddressIndex, setSelectedAddressIndex] = useState(0);
    const [isAddingNewAddress, setIsAddingNewAddress] = useState(false);
    const [editingAddressIndex, setEditingAddressIndex] = useState(-1);

    // Admin Orders State
    const [adminViewTab, setAdminViewTab] = useState("products"); // 'products' or 'orders'
    const [allOrders, setAllOrders] = useState(null);
    const [adminSearchTerm, setAdminSearchTerm] = useState("");
    const [selectedReceiptOrder, setSelectedReceiptOrder] = useState(null);
    const [selectedCategory, setSelectedCategory] = useState("All");

    const ADMIN_EMAIL = "expoztech@gmail.com";

    // ---- Lifecycle / Initialization ----
    useEffect(() => {
        // Load User & Cart from local storage
        try {
            const savedUser = localStorage.getItem("expoz_user");
            if (savedUser) setCurrentUser(JSON.parse(savedUser));

            const savedCart = localStorage.getItem("expoz_cart");
            if (savedCart) setCart(JSON.parse(savedCart));
        } catch (e) {
            console.error("Local storage error:", e);
        }

        // Load Products from Local Cache first (instant display, never blank)
        const cachedProducts = localStorage.getItem("expoz_products_cache");
        if (cachedProducts) {
            try {
                const parsed = JSON.parse(cachedProducts);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    setProducts(parsed);
                }
            } catch (e) {
                console.error("Cache read error:", e);
            }
        }

        // Load Products from Firebase Firestore Real-time
        const unsubscribe = db.collection('products')
            .onSnapshot(
                (snapshot) => {
                    const fetchedProducts = snapshot.docs.map(doc => ({
                        id: doc.id,
                        ...doc.data()
                    }));
                    // Safely sort in-memory so products without createdAt are NOT dropped
                    fetchedProducts.sort((a, b) => {
                        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
                        return tB - tA;
                    });
                    setProducts(fetchedProducts);
                    localStorage.setItem("expoz_products_cache", JSON.stringify(fetchedProducts));
                },
                (error) => {
                    console.error("Firebase fetch error:", error);
                    // Keep cached products if available so store is not emptied
                    const cached = localStorage.getItem("expoz_products_cache");
                    if (cached) {
                        try {
                            const parsed = JSON.parse(cached);
                            if (Array.isArray(parsed)) setProducts(parsed);
                        } catch (e) {
                            setProducts([]);
                        }
                    } else {
                        setProducts([]);
                    }

                    if (error && (error.code === 'permission-denied' || (error.message && error.message.includes('permission')))) {
                        showToast("Firebase Rules Expired! Please update rules in Firebase Console.");
                        const errLog = document.getElementById('error-log');
                        if (errLog) {
                            errLog.innerHTML = `<div style="background:#fee2e2; border:1px solid #ef4444; color:#991b1b; padding:12px; border-radius:8px; margin:10px; font-size:14px; font-family:sans-serif;">
                                ⚠️ <b>Firebase Firestore Security Rules Expired:</b><br/>
                                നിങ്ങളുടെ ഫയർബേസ് ഡാറ്റാബേസിന്റെ 30 ദിവസത്തെ ടെസ്റ്റ് റൂളുകൾ എക്സ്പയർ ആയി. അതിനാൽ പുതിയ പ്രൊഡക്റ്റുകൾ സേവ് ആകുന്നില്ല, പഴയവ കാണുന്നില്ല.<br/>
                                <b>പരിഹാരം:</b> Firebase Console തുറക്കുക &rarr; Firestore Database &rarr; <b>Rules</b> ടാബിൽ പോയി <code>allow read, write: if true;</code> എന്ന് മാറ്റി <b>Publish</b> ചെയ്യുക.
                            </div>`;
                        }
                    } else {
                        showToast("Error connecting to database.");
                    }
                }
            );

        return () => unsubscribe();
    }, []);

    // Load user addresses when currentUser changes
    useEffect(() => {
        if (currentUser && currentUser.email) {
            try {
                const addrs = localStorage.getItem(`expoz_addresses_${currentUser.email}`);
                if (addrs) {
                    const parsedAddrs = JSON.parse(addrs);
                    setSavedAddresses(parsedAddrs);
                    if (parsedAddrs.length > 0) {
                        setSelectedAddressIndex(0);
                        setIsAddingNewAddress(false);
                    } else {
                        setIsAddingNewAddress(true);
                    }
                } else {
                    setSavedAddresses([]);
                    setIsAddingNewAddress(true);
                }
            } catch(e) {
                console.error("Error loading addresses", e);
            }
        } else {
            setSavedAddresses([]);
            setIsAddingNewAddress(true);
        }
    }, [currentUser]);

    // Save cart to local storage whenever it changes
    useEffect(() => {
        localStorage.setItem("expoz_cart", JSON.stringify(cart));
    }, [cart]);

    // Re-run icons script only on view change without blocking UI
    useEffect(() => {
        if (window.lucide && typeof window.lucide.createIcons === 'function') {
            requestAnimationFrame(() => {
                window.lucide.createIcons();
            });
        }
    }, [currentView, isMenuOpen]);

    // Deep-link: If ?product=ID is present in URL, ensure product is loaded and shown
    useEffect(() => {
        try {
            const params = new URLSearchParams(window.location.search);
            const prodId = params.get('product');
            if (prodId) {
                // If already selected, do nothing
                if (selectedProduct && String(selectedProduct.id) === String(prodId)) return;

                // 1. Try finding in loaded products array
                if (products && products.length > 0) {
                    const found = products.find(p => String(p.id) === String(prodId));
                    if (found) {
                        setSelectedProduct(found);
                        setCurrentView('product');
                        return;
                    }
                }

                // 2. Direct single-doc fetch from Firestore for ultra-fast response
                db.collection('products').doc(prodId).get().then(doc => {
                    if (doc.exists) {
                        const prodData = { id: doc.id, ...doc.data() };
                        setSelectedProduct(prodData);
                        setCurrentView('product');
                    }
                }).catch(e => console.error("Direct fetch error:", e));
            }
        } catch(e) {
            console.error("Deep link error:", e);
        }
    }, [products]);

    // Synchronize URL with current view & selectedProduct
    useEffect(() => {
        try {
            const url = new URL(window.location.href);
            if (currentView === 'product' && selectedProduct) {
                if (url.searchParams.get('product') !== String(selectedProduct.id)) {
                    url.searchParams.set('product', selectedProduct.id);
                    window.history.pushState({ productId: selectedProduct.id }, '', url.toString());
                }
            } else if (currentView !== 'product' && url.searchParams.has('product')) {
                // User navigated away from product page
                url.searchParams.delete('product');
                window.history.pushState({}, '', url.toString());
            }
        } catch(e) {}
    }, [currentView, selectedProduct]);

    // Track Meta Pixel ViewContent when viewing a product
    const lastViewedPixelProdRef = React.useRef(null);
    useEffect(() => {
        if (currentView === 'product' && selectedProduct && selectedProduct.id) {
            if (lastViewedPixelProdRef.current !== String(selectedProduct.id)) {
                lastViewedPixelProdRef.current = String(selectedProduct.id);
                const priceNum = parseFloat(String(selectedProduct.price || '0').replace(/[^0-9.]/g, '')) || 0;
                trackPixelEvent('ViewContent', {
                    content_name: selectedProduct.title || selectedProduct.name || 'Product',
                    content_ids: [String(selectedProduct.id)],
                    content_type: 'product',
                    value: priceNum,
                    currency: 'INR'
                });
            }
        } else if (currentView !== 'product') {
            lastViewedPixelProdRef.current = null;
        }
    }, [currentView, selectedProduct]);

    // Handle browser Back/Forward navigation
    useEffect(() => {
        const handlePopState = () => {
            try {
                const params = new URLSearchParams(window.location.search);
                const prodId = params.get('product');
                if (prodId && products && products.length > 0) {
                    const found = products.find(p => String(p.id) === String(prodId));
                    if (found) {
                        setSelectedProduct(found);
                        setCurrentView('product');
                        return;
                    }
                }
                if (!prodId) {
                    setSelectedProduct(null);
                    setCurrentView('store');
                }
            } catch(e) {}
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [products]);

    // Load Admin Orders when tab changes
    useEffect(() => {
        if (currentUser && currentUser.role === 'admin' && (adminViewTab === 'orders' || adminViewTab === 'income')) {
            const unsubscribe = db.collection('orders')
                .orderBy('timestamp', 'desc')
                .onSnapshot(
                    (snapshot) => {
                        const fetchedOrders = snapshot.docs.map(doc => ({
                            id: doc.id,
                            ...doc.data()
                        }));
                        setAllOrders(fetchedOrders);
                    },
                    (error) => {
                        console.error("Firebase order fetch error:", error);
                        // Fallback if index fails
                        if (error.message && error.message.includes('index')) {
                            db.collection('orders').get().then(snap => {
                                setAllOrders(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
                            });
                        } else {
                            setAllOrders([]);
                        }
                    }
                );
            return () => unsubscribe();
        }
    }, [currentUser, adminViewTab]);

    useEffect(() => {
        if (!selectedProduct) return;
        const fetchReviews = async () => {
            try {
                const snapshot = await db.collection('product_reviews')
                    .where('productId', '==', selectedProduct.id)
                    .orderBy('timestamp', 'desc')
                    .get();
                const reviews = [];
                snapshot.forEach(doc => reviews.push({ id: doc.id, ...doc.data() }));
                setProductReviews(reviews);
            } catch (err) {
                console.error("Error fetching reviews:", err);
                if (err.message && err.message.includes('index')) {
                    const fallback = await db.collection('product_reviews')
                        .where('productId', '==', selectedProduct.id)
                        .get();
                    const reviews = [];
                    fallback.forEach(doc => reviews.push({ id: doc.id, ...doc.data() }));
                    setProductReviews(reviews);
                } else {
                    setProductReviews([]);
                }
            }
        };
        fetchReviews();
    }, [selectedProduct]);

    const handleReviewPhotoUpload = (e) => {
        const files = Array.from(e.target.files);
        files.forEach(file => {
            const reader = new FileReader();
            reader.onloadend = () => {
                setNewReview(prev => ({...prev, photos: [...prev.photos, reader.result]}));
            };
            reader.readAsDataURL(file);
        });
    };

    // Helper function to check if a product is purchased in any order on this device or by current user
    const checkIsProductPurchased = (pId, pTitle) => {
        if (currentUser && currentUser.role === 'admin') return true;

        const prodId = String(pId || '');
        const targetTitle = (pTitle || '').toLowerCase().trim();

        // 1. Device-wide purchased list (fastest & most reliable on device)
        try {
            const devicePurchased = JSON.parse(localStorage.getItem('expoz_device_purchased') || '[]');
            if (Array.isArray(devicePurchased) && devicePurchased.map(String).includes(prodId)) return true;
        } catch(e) {}

        // 2. Check all expoz_purchased_* keys in localStorage
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith('expoz_purchased_')) {
                    const list = JSON.parse(localStorage.getItem(key) || '[]');
                    if (Array.isArray(list) && list.map(String).includes(prodId)) return true;
                }
            }
        } catch(e) {}

        // 3. Helper to match an order against product
        const orderMatchesProduct = (ord) => {
            if (!ord) return false;
            const status = (ord.status || '').toLowerCase();
            if (status.includes('cancel') || status.includes('return')) return false;

            // Check productIds array
            if (ord.productIds && Array.isArray(ord.productIds)) {
                if (ord.productIds.map(String).includes(prodId)) return true;
            }

            // Check products text string
            if (ord.products && typeof ord.products === 'string') {
                const orderProductsStr = ord.products.toLowerCase();
                if (!targetTitle) return false;

                const cleanOrderStr = orderProductsStr.replace(/\s*\(x\d+\)/gi, '').trim();
                if (orderProductsStr.includes(targetTitle) || targetTitle.includes(cleanOrderStr)) return true;

                // Split into individual items if multiple products in order
                const items = orderProductsStr.split(',').map(s => s.replace(/\s*\(x\d+\)/gi, '').trim());
                for (const item of items) {
                    if (!item) continue;
                    if (targetTitle.includes(item) || item.includes(targetTitle)) return true;

                    // Word overlap matching
                    const itemWords = item.split(/\s+/).filter(w => w.length > 2);
                    const titleWords = targetTitle.split(/\s+/).filter(w => w.length > 2);
                    if (itemWords.length > 0 && titleWords.length > 0) {
                        const matches = itemWords.filter(w => titleWords.includes(w));
                        if (matches.length >= Math.min(2, itemWords.length)) return true;
                    }
                }
            }
            return false;
        };

        // 4. Check all expoz_orders_* keys in localStorage
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith('expoz_orders_')) {
                    const orders = JSON.parse(localStorage.getItem(key) || '[]');
                    if (Array.isArray(orders) && orders.some(orderMatchesProduct)) return true;
                }
            }
        } catch(e) {}

        return false;
    };

    // Check if the current user has purchased the selected product (Verified Buyer for reviews)
    useEffect(() => {
        let isMounted = true;

        const checkReviewEligibility = async () => {
            if (!selectedProduct) {
                if (isMounted) setCanUserReview(false);
                return;
            }

            // Admin can always review for testing
            if (currentUser && currentUser.role === 'admin') {
                if (isMounted) setCanUserReview(true);
                return;
            }

            const prodId = String(selectedProduct.id || '');
            const prodTitle = selectedProduct.title || selectedProduct.name || '';

            // Check local device & cached orders first (instant)
            if (checkIsProductPurchased(prodId, prodTitle)) {
                if (isMounted) setCanUserReview(true);
                return;
            }

            // Determine user email from currentUser or localStorage
            let userEmail = currentUser && currentUser.email ? currentUser.email : null;
            if (!userEmail) {
                try {
                    const saved = localStorage.getItem("expoz_user");
                    if (saved) {
                        const parsed = JSON.parse(saved);
                        if (parsed && parsed.email) userEmail = parsed.email;
                    }
                } catch(e) {}
            }

            if (!userEmail) {
                if (isMounted) setCanUserReview(false);
                return;
            }

            userEmail = userEmail.toLowerCase().trim();

            // Check Firestore orders in background
            try {
                const snap = await db.collection('orders')
                    .where('email', '==', userEmail)
                    .get();

                let hasBought = false;
                snap.forEach(doc => {
                    const ord = doc.data();
                    const status = (ord.status || '').toLowerCase();
                    if (!status.includes('cancel') && !status.includes('return')) {
                        if (ord.productIds && ord.productIds.map(String).includes(prodId)) hasBought = true;
                        if (ord.products && typeof ord.products === 'string') {
                            const pLower = ord.products.toLowerCase();
                            const tLower = prodTitle.toLowerCase().trim();
                            if (pLower.includes(tLower) || tLower.includes(pLower.replace(/\s*\(x\d+\)/gi, '').trim())) hasBought = true;
                        }
                    }
                });

                if (hasBought) {
                    if (isMounted) setCanUserReview(true);
                    try {
                        const devicePurchased = JSON.parse(localStorage.getItem('expoz_device_purchased') || '[]');
                        if (!devicePurchased.map(String).includes(prodId)) {
                            devicePurchased.push(prodId);
                            localStorage.setItem('expoz_device_purchased', JSON.stringify(devicePurchased));
                        }
                    } catch(e) {}
                } else {
                    if (isMounted) setCanUserReview(false);
                }
            } catch(err) {
                console.warn("Could not verify purchase from Firestore:", err);
                if (isMounted) setCanUserReview(false);
            }
        };

        checkReviewEligibility();

        return () => { isMounted = false; };
    }, [selectedProduct, currentUser]);

    const handleSubmitReview = async (e) => {
        e.preventDefault();

        let finalUserName = "Customer";
        if (newReview.userName.trim()) {
            finalUserName = newReview.userName.trim();
        } else if (currentUser) {
            finalUserName = currentUser.email.split('@')[0];
        } else {
            showToast("Please enter your name");
            return;
        }

        if (newReview.rating === 0) {
            showToast("Please select a star rating");
            return;
        }

        if (!newReview.comment.trim()) {
            showToast("Please write a comment");
            return;
        }

        // Enforce verified buyer check on submit
        if (currentUser && currentUser.role !== 'admin') {
            const prodId = String(selectedProduct.id || '');
            const prodTitle = selectedProduct.title || selectedProduct.name || '';
            const verified = checkIsProductPurchased(prodId, prodTitle);

            if (!verified) {
                showToast("Only verified buyers can submit reviews.");
                return;
            }
        }

        setIsSubmittingReview(true);
        try {
            const reviewData = {
                productId: selectedProduct.id,
                userName: finalUserName,
                email: currentUser ? currentUser.email : "guest@xzestore.local",
                rating: newReview.rating,
                comment: newReview.comment,
                photos: newReview.photos,
                verifiedPurchase: true,
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            };

            const docRef = await db.collection('product_reviews').add(reviewData);

            setProductReviews([{
                id: docRef.id,
                ...reviewData,
                timestamp: { toDate: () => new Date() }
            }, ...(productReviews || [])]);

            // Increment review count on product
            const currentRatingData = getProductRatingData(selectedProduct);
            const newReviewsCount = Number(currentRatingData.reviews) + 1;
            db.collection('products').doc(selectedProduct.id).update({
                reviews: String(newReviewsCount)
            }).catch(e => console.warn(e));

            // Update in local products state
            setProducts(prev => prev ? prev.map(p => p.id === selectedProduct.id ? { ...p, reviews: String(newReviewsCount) } : p) : prev);
            setSelectedProduct(prev => prev ? { ...prev, reviews: String(newReviewsCount) } : prev);

            showToast("Review submitted successfully!");
            setNewReview({ rating: 0, comment: "", photos: [], userName: "" });
            setCurrentView('product');

        } catch (error) {
            console.error("Error submitting review:", error);
            showToast("Failed to submit review");
        } finally {
            setIsSubmittingReview(false);
        }
    };

    // ---- Helpers ----
    const showToast = (msg) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(""), 3000);
    };

    // ---- Auth Logic ----
    const handleLogin = async (e) => {
        e.preventDefault();
        if (!authEmail) {
            showToast("Please enter your email");
            return;
        }

        let userObj = { email: authEmail, role: 'customer' };
        if (authEmail.toLowerCase() === ADMIN_EMAIL) {
            if (!authPassword || authPassword !== "860658") {
                showToast("Incorrect Admin Password!");
                return;
            }
            userObj.role = 'admin';
        } else {
            if (!authEmail.toLowerCase().endsWith('@gmail.com')) {
                showToast("Please login using a Google (@gmail.com) email address.");
                return;
            }
        }

        setCurrentUser(userObj);
        localStorage.setItem("expoz_user", JSON.stringify(userObj));
        showToast("Logged in successfully!");

        if (userObj.role === 'admin') setCurrentView('admin');
        else setCurrentView('store');
    };

    const handleLogout = () => {
        setCurrentUser(null);
        localStorage.removeItem("expoz_user");
        setCurrentView('store');
        showToast("Logged out successfully");
    };

    // ---- Admin Logic (Firebase) ----
    const handleSaveProduct = async (e) => {
        e.preventDefault();
        if (!newProduct.title || !newProduct.price) {
            showToast("Title and Price are required!");
            return;
        }
        if (!newProduct.image || newProduct.image === "") {
            showToast("Please wait for image to upload or select an image!");
            return;
        }

        setIsSavingProduct(true);
        try {
            if (editingProductId) {
                // Update existing product in Firestore
                await db.collection('products').doc(editingProductId).update({
                    title: newProduct.title,
                    price: newProduct.price,
                    mrp: newProduct.mrp,
                    wholesalePrice: newProduct.wholesalePrice || "",
                    image: newProduct.image,
                    images: newProduct.images || [],
                    description: newProduct.description,
                    category: newProduct.category || "Fashion"
                });

                // Update local cache
                try {
                    let cached = JSON.parse(localStorage.getItem("expoz_products_cache") || "[]");
                    cached = cached.map(p => p.id === editingProductId ? {
                        ...p,
                        title: newProduct.title,
                        price: newProduct.price,
                        mrp: newProduct.mrp,
                        wholesalePrice: newProduct.wholesalePrice || "",
                        image: newProduct.image,
                        images: newProduct.images || [],
                        description: newProduct.description,
                        category: newProduct.category || "Fashion"
                    } : p);
                    localStorage.setItem("expoz_products_cache", JSON.stringify(cached));
                    setProducts(cached);
                } catch(e) {}

                showToast("Product updated successfully!");
            } else {
                // Add new product to Firestore
                let newId = 'prod_' + Date.now();
                try {
                    const docRef = await db.collection('products').add({
                        title: newProduct.title,
                        price: newProduct.price,
                        mrp: newProduct.mrp,
                        wholesalePrice: newProduct.wholesalePrice || "",
                        image: newProduct.image,
                        images: newProduct.images || [],
                        description: newProduct.description,
                        category: newProduct.category || "Fashion",
                        rating: 4.5,
                        reviews: "0",
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    newId = docRef.id;
                } catch (fsErr) {
                    console.error("Firestore save error:", fsErr);
                    if (fsErr && (fsErr.code === 'permission-denied' || (fsErr.message && fsErr.message.includes('permission')))) {
                        alert("⚠️ Firebase Firestore Rules Expired!\n\nനിങ്ങളുടെ Firebase Console-ൽ Firestore Database -> Rules ടാബ് തുറന്ന്:\nallow read, write: if true;\nഎന്ന് നൽകി Publish ചെയ്യുക.\n\n(എങ്കിലും ഈ പ്രൊഡക്റ്റ് നഷ്ടപ്പെടാതെ താൽക്കാലികമായി സ്റ്റോറിൽ സേവ് ചെയ്തിട്ടുണ്ട്).");
                    } else {
                        throw fsErr;
                    }
                }

                // Add to local cache so it immediately stays in store
                const savedItem = {
                    id: newId,
                    title: newProduct.title,
                    price: newProduct.price,
                    mrp: newProduct.mrp,
                    wholesalePrice: newProduct.wholesalePrice || "",
                    image: newProduct.image,
                    images: newProduct.images || [],
                    description: newProduct.description,
                    category: newProduct.category || "Fashion",
                    rating: 4.5,
                    reviews: "0",
                    createdAt: new Date().toISOString()
                };
                let cached = [];
                try { cached = JSON.parse(localStorage.getItem("expoz_products_cache") || "[]"); } catch(e){}
                cached.unshift(savedItem);
                localStorage.setItem("expoz_products_cache", JSON.stringify(cached));
                setProducts([...cached]);

                showToast("Product published to database!");
            }

            setNewProduct({ title: "", price: "", mrp: "", wholesalePrice: "", image: "", images: [], description: "", category: "Fashion" });
            setEditingProductId(null);

            const fileInput = document.getElementById('image-upload-input');
            if (fileInput) fileInput.value = '';
        } catch (error) {
            console.error("Error saving product:", error);
            showToast("Failed to save product.");
        } finally {
            setIsSavingProduct(false);
        }
    };

    const handleEditProduct = (prod) => {
        setNewProduct({
            title: prod.title,
            price: prod.price,
            mrp: prod.mrp || "",
            wholesalePrice: prod.wholesalePrice || "",
            image: prod.image,
            images: prod.images || (prod.image ? [prod.image] : []),
            description: prod.description || "",
            category: prod.category || "Fashion"
        });
        setEditingProductId(prod.id);
        window.scrollTo(0, 0);
    };

    const handleDeleteProduct = async (id) => {
        if (!window.confirm("Are you sure you want to delete this product?")) return;
        try {
            await db.collection('products').doc(id).delete().catch(e => console.warn(e));
            // Remove from local cache
            try {
                let cached = JSON.parse(localStorage.getItem("expoz_products_cache") || "[]");
                cached = cached.filter(p => p.id !== id);
                localStorage.setItem("expoz_products_cache", JSON.stringify(cached));
                setProducts(cached);
            } catch(e) {}
            showToast("Product deleted!");
        } catch (error) {
            console.error("Error deleting product:", error);
            showToast("Failed to delete product.");
        }
    };

    const handleUpdateOrderStatus = async (orderId, newStatus) => {
        try {
            const updateData = { status: newStatus };
            if (newStatus === 'Order Confirmed') {
                updateData.confirmedAt = new Date().toISOString();
            }
            if (newStatus === 'Shipped') {
                updateData.shippedAt = new Date().toISOString();
            }
            if (newStatus === 'Out For Delivery') {
                updateData.outForDeliveryAt = new Date().toISOString();
            }
            if (newStatus === 'Delivered') {
                updateData.deliveredAt = new Date().toISOString();
            }
            await db.collection('orders').doc(orderId).update(updateData);
            showToast("Order status updated!");
        } catch (error) {
            console.error("Error updating order status:", error);
            showToast("Failed to update status.");
        }
    };

    const handleCancelOrder = async (order) => {
        const reason = window.prompt("Are you sure you want to request cancellation for this order? If yes, please enter the reason:");
        if (reason === null) return false; // User clicked cancel on the prompt

        try {
            let docId = order.id;
            if (!docId) {
                const snap = await db.collection('orders').where('orderId', '==', order.orderId).limit(1).get();
                if (!snap.empty) docId = snap.docs[0].id;
            }
            if (!docId) {
                showToast("Order not found in database. Please try again.");
                return false;
            }
            await db.collection('orders').doc(docId).update({
                status: 'Cancellation Requested',
                cancellationReason: reason || "No reason provided"
            });
            showToast("Cancellation requested successfully");

            // Open WhatsApp Message for cancellation
            const cancelMessage = `*Cancellation Requested!*\n\n*Order ID:* ${order.orderId}\n*Customer:* ${order.name}\n*Reason:* ${reason || "No reason provided"}\n\n_The customer has requested to cancel their order._`;
            const encodedMessage = encodeURIComponent(cancelMessage);

            // Send cancellation alert to Apps Script (which forwards to ntfy server-side)
            await Promise.race([
                fetch("https://script.google.com/macros/s/AKfycbwpPGzU_hDD3vN_lkrbc8_m6SAJ5_HCxGowzHczg_ZDjIJWPMw8T7gKPr1VTOtGTxAU/exec", {
                    method: "POST",
                    mode: "no-cors",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify({
                        action: "cancel",
                        orderId: order.orderId,
                        name: order.name,
                        phone: order.phone || "",
                        reason: reason || "No reason provided"
                    })
                }).catch(e => console.error("Sheet cancel notify error:", e)),
                new Promise(resolve => setTimeout(resolve, 1200))
            ]);

            window.location.href = `https://wa.me/918606588738?text=${encodedMessage}`;
            return true;
        } catch (error) {
            console.error("Error cancelling order:", error);
            showToast("Failed to request cancellation.");
            return false;
        }
    };

    const handleReturnOrder = async (order) => {
        const reason = window.prompt("Are you sure you want to request a return for this order? If yes, please enter the reason (e.g. damaged, wrong item):");
        if (reason === null) return false; // User clicked cancel on the prompt

        try {
            // Find Firestore doc ID: prefer order.id, else query by orderId
            let docId = order.id;
            if (!docId) {
                const snap = await db.collection('orders').where('orderId', '==', order.orderId).limit(1).get();
                if (!snap.empty) docId = snap.docs[0].id;
            }
            if (!docId) {
                showToast("Order not found in database. Please try again.");
                return false;
            }
            await db.collection('orders').doc(docId).update({
                status: 'Return Requested',
                returnReason: reason || "No reason provided"
            });
            showToast("Return requested successfully");

            // Send return data to Google Sheets & ntfy (server-side via Apps Script)
            await Promise.race([
                fetch("https://script.google.com/macros/s/AKfycbwpPGzU_hDD3vN_lkrbc8_m6SAJ5_HCxGowzHczg_ZDjIJWPMw8T7gKPr1VTOtGTxAU/exec", {
                    method: "POST",
                    mode: "no-cors",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify({
                        action: "return",
                        orderId: order.orderId,
                        name: order.name,
                        phone: order.phone,
                        email: order.email || "",
                        products: order.products,
                        total: order.total,
                        reason: reason || "No reason provided"
                    })
                }).catch(e => console.error("Sheet return error:", e)),
                new Promise(resolve => setTimeout(resolve, 1200))
            ]);

            // Open WhatsApp Message for return
            const returnMessage = `*Return Requested!*\n\n*Order ID:* ${order.orderId}\n*Customer:* ${order.name}\n*Reason:* ${reason || "No reason provided"}\n\n_The customer has requested to return their order._`;
            const encodedMessage = encodeURIComponent(returnMessage);

            window.location.href = `https://wa.me/918606588738?text=${encodedMessage}`;
            return true;
        } catch (error) {
            console.error("Error returning order:", error);
            showToast("Failed to request return.");
            return false;
        }
    };

    const handleAdminDeleteOrder = async (orderId) => {
        if (!window.confirm("Are you sure you want to permanently delete this order? It will be removed from the customer's history as well.")) {
            return;
        }
        try {
            await db.collection('orders').doc(orderId).delete();
            // Also delete from Google Sheet
            fetch("https://script.google.com/macros/s/AKfycbwpPGzU_hDD3vN_lkrbc8_m6SAJ5_HCxGowzHczg_ZDjIJWPMw8T7gKPr1VTOtGTxAU/exec", {
                method: "POST",
                mode: "no-cors",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "delete", orderId: orderId })
            }).catch(e => console.error("Sheet delete error:", e));
            showToast("Order permanently deleted!");
        } catch (error) {
            console.error("Error deleting order:", error);
            showToast("Failed to delete order.");
        }
    };

    const handleImageUpload = (e) => {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;

        setIsUploadingImage(true);
        let processedCount = 0;

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (event) => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const canvas = document.createElement('canvas');
                        let width = img.width;
                        let height = img.height;
                        const MAX_SIZE = 800;

                        if (width > height) {
                            if (width > MAX_SIZE) {
                                height *= MAX_SIZE / width;
                                width = MAX_SIZE;
                            }
                        } else {
                            if (height > MAX_SIZE) {
                                width *= MAX_SIZE / height;
                                height = MAX_SIZE;
                            }
                        }

                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');

                        ctx.fillStyle = "#ffffff";
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.drawImage(img, 0, 0, width, height);

                        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
                        setNewProduct(prev => {
                            const newImages = [...(prev.images || []), compressedBase64];
                            return {
                                ...prev,
                                images: newImages,
                                image: newImages[0] // Set first image as main thumbnail
                            };
                        });
                    } catch (err) {
                        console.error("Canvas error", err);
                        showToast("Error processing one of the images.");
                    } finally {
                        processedCount++;
                        if (processedCount === files.length) setIsUploadingImage(false);
                    }
                };
                img.onerror = () => {
                    showToast("Failed to load an image. Format might not be supported.");
                    processedCount++;
                    if (processedCount === files.length) setIsUploadingImage(false);
                };
                img.src = event.target.result;
            };
            reader.onerror = () => {
                showToast("Failed to read a file.");
                processedCount++;
                if (processedCount === files.length) setIsUploadingImage(false);
            };
            reader.readAsDataURL(file);
        });
    };

    // ---- Store & Cart Logic ----
    const [productQty, setProductQty] = React.useState(1);

    const handleAddToCart = (e) => {
        if(e) e.stopPropagation();
        if (!selectedProduct) return;
        const addQty = productQty || 1;
        setCart(prev => {
            const exists = prev.find(item => item.id === selectedProduct.id);
            if (exists) {
                return prev.map(item => item.id === selectedProduct.id ? { ...item, qty: item.qty + addQty } : item);
            }
            return [...prev, { ...selectedProduct, qty: addQty }];
        });
        const unitPrice = parseFloat(String(selectedProduct.price || '0').replace(/[^0-9.]/g, '')) || 0;
        trackPixelEvent('AddToCart', {
            content_name: selectedProduct.title || selectedProduct.name || 'Product',
            content_ids: [String(selectedProduct.id)],
            content_type: 'product',
            value: unitPrice * addQty,
            currency: 'INR'
        });
        showToast("Product added to cart");
    };

    const handleRemoveFromCart = (id) => {
        setCart(prev => prev.filter(item => item.id !== id));
        showToast("Product removed from cart");
    };

    const handleBuyNow = (product) => {
        const qty = productQty || 1;
        const unitPrice = parseFloat(String(product?.price || '0').replace(/[^0-9.]/g, '')) || 0;
        trackPixelEvent('InitiateCheckout', {
            content_ids: product?.id ? [String(product.id)] : [],
            content_type: 'product',
            num_items: qty,
            value: unitPrice * qty,
            currency: 'INR'
        });
        setSelectedProduct(product);
        setCheckoutMode('single');
        setCurrentView("checkout");
        window.scrollTo(0, 0);
    };

    const handleUpdateCartQty = (id, delta) => {
        setCart(prev => prev
            .map(item => item.id === id ? { ...item, qty: Math.max(1, item.qty + delta) } : item)
        );
    };

    const handleCartCheckout = () => {
        const numItems = cart.reduce((sum, item) => sum + (item.qty || 1), 0);
        const cartVal = cart.reduce((sum, item) => sum + (parseFloat(String(item.price || '0').replace(/[^0-9.]/g, '')) || 0) * (item.qty || 1), 0);
        trackPixelEvent('InitiateCheckout', {
            content_ids: cart.map(item => String(item.id)),
            content_type: 'product',
            num_items: numItems,
            value: cartVal,
            currency: 'INR'
        });
        setCheckoutMode('cart');
        setCurrentView("checkout");
        window.scrollTo(0, 0);
    };

    // ---- Product Sharing Logic ----
    const handleShareProduct = (prodToShare = selectedProduct) => {
        if (!prodToShare) return;
        try {
            const url = new URL(window.location.href);
            url.searchParams.set('product', prodToShare.id);
            const shareUrl = url.toString();
            const shareTitle = prodToShare.title || "xzestore Product";
            const shareText = `Check out ${prodToShare.title} on xzestore! Only ${prodToShare.price}`;

            if (navigator.share) {
                navigator.share({
                    title: shareTitle,
                    text: shareText,
                    url: shareUrl
                }).catch(() => {});
            } else if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).then(() => {
                    showToast("Product link copied to clipboard!");
                }).catch(() => {
                    prompt("Copy product link:", shareUrl);
                });
            } else {
                prompt("Copy product link:", shareUrl);
            }
        } catch(e) {
            console.error("Share error:", e);
        }
    };

    const handleWhatsAppShare = (prodToShare = selectedProduct) => {
        if (!prodToShare) return;
        try {
            const url = new URL(window.location.href);
            url.searchParams.set('product', prodToShare.id);
            const shareUrl = url.toString();
            const waText = encodeURIComponent(`*${prodToShare.title}*\nPrice: ${prodToShare.price}\n\nView & Order here:\n${shareUrl}`);
            window.open(`https://api.whatsapp.com/send?text=${waText}`, '_blank');
        } catch(e) {
            console.error("WhatsApp share error:", e);
        }
    };

    // ---- Order Logic ----
    const handleOrderInputChange = (e) => {
        const { name, value } = e.target;
        setOrderFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleEditAddress = (idx, e) => {
        e.stopPropagation();
        setOrderFormData(savedAddresses[idx]);
        setEditingAddressIndex(idx);
        setIsAddingNewAddress(true);
    };

    const handleDeleteAddress = (idx, e) => {
        e.stopPropagation();
        if(window.confirm("Are you sure you want to delete this address?")) {
            const updatedAddresses = savedAddresses.filter((_, i) => i !== idx);
            setSavedAddresses(updatedAddresses);
            const checkoutEmail = currentUser ? currentUser.email : savedAddresses[idx]?.email;
            if (checkoutEmail) {
                localStorage.setItem(`expoz_addresses_${checkoutEmail}`, JSON.stringify(updatedAddresses));
            }
            if(selectedAddressIndex === idx) {
                setSelectedAddressIndex(0);
            } else if (selectedAddressIndex > idx) {
                setSelectedAddressIndex(selectedAddressIndex - 1);
            }
            if (updatedAddresses.length === 0) {
                setIsAddingNewAddress(true);
            }
        }
    };

    const handlePlaceOrder = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        showToast("Processing your order...");

        const generatedId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
        setOrderId(generatedId);

        const itemsToCheckout = checkoutMode === 'single' ? [ { ...selectedProduct, qty: productQty || 1 } ] : cart;
        const orderTotal = itemsToCheckout.reduce((total, item) => {
            const priceVal = parseInt(String(item.price||'0').replace(/[^\d]/g, ''), 10) || 0;
            return total + (priceVal * item.qty);
        }, 0);

        const addressToUse = (!isAddingNewAddress && savedAddresses.length > 0 && selectedAddressIndex >= 0)
            ? savedAddresses[selectedAddressIndex]
            : orderFormData;

        const checkoutEmail = currentUser ? currentUser.email : addressToUse.email;

        const fullAddress = `House: ${addressToUse.address1}, Road/Area: ${addressToUse.address2}, Landmark: ${addressToUse.landmark || 'N/A'}, City: ${addressToUse.city}, State: ${addressToUse.state}, PIN: ${addressToUse.pincode}`;

        const textMessage = `*New Order Placed!*\n\n*Order ID:* ${generatedId}\n*Customer:* ${addressToUse.name}\n*Phone:* ${addressToUse.phone}\n*Email:* ${checkoutEmail}\n*Address:* ${fullAddress}\n\n*Products:*\n${itemsToCheckout.map(i => `- ${i.title} (x${i.qty})`).join('\n')}\n\n*Total Amount:* ₹${orderTotal}\n\n_Payment Method: Cash on Delivery_`;

        const orderData = {
            orderId: generatedId,
            name: addressToUse.name,
            phone: addressToUse.phone,
            email: checkoutEmail,
            address: fullAddress,
            products: itemsToCheckout.map(i => `${i.title} (x${i.qty})`).join(', '),
            productIds: itemsToCheckout.map(i => String(i.id)),
            total: orderTotal,
            timestamp: firebase.firestore.FieldValue.serverTimestamp(),
            status: "Pending"
        };

        try {
            // 0. Auto Login if Guest
            if (!currentUser) {
                const userObj = { email: checkoutEmail, role: 'customer' };
                setCurrentUser(userObj);
                localStorage.setItem("expoz_user", JSON.stringify(userObj));
            }

            // 0.5 Save New Address if applicable
            if (isAddingNewAddress) {
                const newAddr = {
                    name: addressToUse.name,
                    phone: addressToUse.phone,
                    email: checkoutEmail,
                    address1: addressToUse.address1,
                    address2: addressToUse.address2,
                    landmark: addressToUse.landmark,
                    city: addressToUse.city,
                    state: addressToUse.state,
                    pincode: addressToUse.pincode
                };
                let updatedAddresses;
                if (editingAddressIndex >= 0) {
                    updatedAddresses = [...savedAddresses];
                    updatedAddresses[editingAddressIndex] = newAddr;
                    setEditingAddressIndex(-1);
                } else {
                    updatedAddresses = [...savedAddresses, newAddr];
                }
                setSavedAddresses(updatedAddresses);
                localStorage.setItem(`expoz_addresses_${checkoutEmail}`, JSON.stringify(updatedAddresses));
            }

            // 1. Save order to Firestore (Fire and forget to avoid UI lag)
            firebase.firestore().collection('orders').doc(generatedId).set(orderData).catch(e => console.error(e));

            // Track Meta Pixel Purchase event
            trackPixelEvent('Purchase', {
                content_ids: itemsToCheckout.map(i => String(i.id)),
                content_type: 'product',
                num_items: itemsToCheckout.reduce((sum, i) => sum + (i.qty || 1), 0),
                value: orderTotal,
                currency: 'INR'
            });

            // 1.5 Save order to local cache so My Orders always has it
            try {
                let userOrders = JSON.parse(localStorage.getItem(`expoz_orders_${checkoutEmail}`) || "[]");
                userOrders.unshift({
                    ...orderData,
                    timestamp: new Date().toISOString()
                });
                localStorage.setItem(`expoz_orders_${checkoutEmail}`, JSON.stringify(userOrders));

                // Save purchased products for verified reviews
                const newIds = itemsToCheckout.map(i => String(i.id));

                try {
                    const devicePurchased = JSON.parse(localStorage.getItem('expoz_device_purchased') || '[]');
                    const mergedDevice = Array.from(new Set([...devicePurchased, ...newIds]));
                    localStorage.setItem('expoz_device_purchased', JSON.stringify(mergedDevice));
                } catch(e) {}

                if (checkoutEmail) {
                    const purchasedKey = `expoz_purchased_${checkoutEmail.toLowerCase().trim()}`;
                    const existing = JSON.parse(localStorage.getItem(purchasedKey) || '[]');
                    const merged = Array.from(new Set([...existing, ...newIds]));
                    localStorage.setItem(purchasedKey, JSON.stringify(merged));
                }
            } catch(e) {}

            // 2. Send data to Google Sheets & ntfy push notification via Apps Script Web App (server-side)
            fetch("https://script.google.com/macros/s/AKfycbwpPGzU_hDD3vN_lkrbc8_m6SAJ5_HCxGowzHczg_ZDjIJWPMw8T7gKPr1VTOtGTxAU/exec", {
                method: "POST",
                mode: "no-cors",
                headers: {
                    "Content-Type": "text/plain;charset=utf-8",
                },
                body: JSON.stringify(orderData)
            }).catch(e => console.error(e));

            // 3. Artificial 1 second delay for better user experience
            setTimeout(() => {
                // Show success view and play sound
                setCurrentView("success");
                if (checkoutMode === 'cart') setCart([]);
                window.scrollTo(0,0);
                setIsSubmitting(false);

                try {
                    const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
                    audio.play().catch(e => console.log("Audio error: ", e));
                } catch(e) {}

                // Temporarily disabled automatic WhatsApp redirect until new number is provided
                // setTimeout(() => {
                //     const encodedMessage = encodeURIComponent(textMessage);
                //     window.location.href = `https://wa.me/918606588738?text=${encodedMessage}`;
                // }, 2000);

            }, 1000);

        } catch (error) {
            console.error("Error placing order:", error);
            showToast("Failed to place order. Please try again.");
            setIsSubmitting(false);
        }
    };

    // ================= VIEWS =================

    const renderHeader = () => (
        <header>
            {isMenuOpen && (
                <div className="side-menu-overlay" onClick={() => setIsMenuOpen(false)}>
                    <div className={`side-menu ${isMenuOpen ? 'open' : ''}`} onClick={e => e.stopPropagation()}>
                        <div className="side-menu-header">
                            <h3>Menu</h3>
                            <button className="close-menu-btn" onClick={() => setIsMenuOpen(false)}>
                                <Icon name="x" size="24" />
                            </button>
                        </div>
                        <div className="side-menu-content">
                            {currentUser && (
                                <div className="user-info-box">
                                    <div style={{background: 'var(--accent-color)', width: '40px', height: '40px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 'bold', fontSize: '1.2rem'}}>
                                        {currentUser.email.charAt(0).toUpperCase()}
                                    </div>
                                    <div style={{minWidth: 0, flex: 1}}>
                                        <div style={{fontWeight: '700', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '200px'}}>{currentUser.email}</div>
                                        <div style={{fontSize: '0.8rem', color: 'var(--accent-color)', fontWeight: '600'}}>{currentUser.role === 'admin' ? 'Administrator' : 'Customer'}</div>
                                    </div>
                                </div>
                            )}
                            <ul className="menu-links">
                                <li onClick={() => { setIsMenuOpen(false); setCurrentView('store'); }}><Icon name="home" size="20" /> Home</li>
                                <li onClick={() => { setIsMenuOpen(false); setCurrentView('cart'); }}><Icon name="shopping-cart" size="20" /> Cart ({cart.length})</li>
                                {currentUser && currentUser.role === 'admin' && (
                                    <li onClick={() => { setIsMenuOpen(false); setCurrentView('admin'); }}><Icon name="layout-dashboard" size="20" /> Admin Dashboard</li>
                                )}
                                {currentUser && (
                                    <li onClick={() => { setIsMenuOpen(false); setCurrentView('myorders'); }}><Icon name="package" size="20" /> My Orders</li>
                                )}
                                <li><Icon name="settings" size="20" /> Settings</li>
                                <li onClick={() => { setIsMenuOpen(false); alert('Help center coming soon!'); }}><Icon name="help-circle" size="20" /> Help</li>
                                <li onClick={() => { setIsMenuOpen(false); alert('xzestore version 1.0.0'); }}><Icon name="info" size="20" /> About</li>
                                {currentUser ? (
                                    <li onClick={() => { setIsMenuOpen(false); handleLogout(); }} style={{color: 'var(--danger-color)'}}><Icon name="log-out" size="20" /> Logout</li>
                                ) : (
                                    <li onClick={() => { setIsMenuOpen(false); setCurrentView('login'); }}><Icon name="log-in" size="20" /> Sign In</li>
                                )}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
            <div className="header-top">
                <div className="nav-container">
                    <div style={{display: 'flex', alignItems: 'center', gap: '1rem'}}>
                        <button className="menu-btn" onClick={() => setIsMenuOpen(true)}>
                            <Icon name="menu" size="28" />
                        </button>
                        <div className="logo" onClick={() => setCurrentView('store')} style={{ display: 'flex', alignItems: 'center' }}>
                            <img src="logo.jpg" alt="xzestore logo" style={{height: '60px', mixBlendMode: 'multiply', objectFit: 'contain', margin: '-5px 0 0 -5px'}} />
                        </div>
                    </div>

                    <div className="search-container" style={{display: currentView === 'login' ? 'none' : 'flex'}}>
                        <Icon name="search" size="18" className="search-icon" />
                        <input type="text" className="search-input" placeholder="Search for products..." />
                        <button className="search-btn">Search</button>
                    </div>

                    <div className="header-actions">
                        {currentUser ? (
                            <React.Fragment key="logged-in-nav">
                                {currentUser.role === 'admin' && (
                                    <button className="action-link" onClick={() => setCurrentView('admin')}>
                                        <Icon name="layout-dashboard" size="22" />
                                        <span>Dashboard</span>
                                    </button>
                                )}
                                <button className="action-link" onClick={handleLogout}>
                                    <Icon name="log-out" size="22" />
                                    <span>Logout</span>
                                </button>
                            </React.Fragment>
                        ) : (
                            <button key="logged-out-nav" className="action-link" onClick={() => setCurrentView('login')}>
                                <Icon name="user" size="22" />
                                <span>Sign In</span>
                            </button>
                        )}

                        <button className="cart-btn" aria-label="Cart" onClick={() => setCurrentView('cart')}>
                            <Icon name="shopping-cart" size="22" />
                            <span>Cart</span>
                            {cart.length > 0 && <span className="cart-badge">{cart.length}</span>}
                        </button>
                    </div>
                </div>
            </div>

            {(currentView === 'store' || currentView === 'product') && (
                <div className="category-nav">
                    <ul className="cat-list">
                        <li><a className="cat-link active" onClick={() => setCurrentView('store')}>All Products</a></li>
                        <li><a className="cat-link">Electronics</a></li>
                        <li><a className="cat-link">Mobile Accessories</a></li>
                        <li><a className="cat-link">Offers Zone</a></li>
                    </ul>
                </div>
            )}
        </header>
    );

    const renderLogin = () => (
        <div className="animate-fade-in auth-container">
            <div className="auth-header">
                <h2 className="auth-title">Welcome Back</h2>
                <p className="auth-subtitle">Enter your Google email to login</p>
            </div>
            <form onSubmit={handleLogin}>
                <div className="form-group">
                    <label className="form-label">Email Address</label>
                    <input
                        type="email"
                        className="form-input"
                        required
                        placeholder="name@gmail.com"
                        value={authEmail}
                        onChange={e => setAuthEmail(e.target.value)}
                    />
                </div>
                {authEmail.toLowerCase() === ADMIN_EMAIL && (
                    <div className="form-group">
                        <label className="form-label">Admin Password</label>
                        <input
                            type="password"
                            className="form-input"
                            required
                            placeholder="••••••••"
                            value={authPassword}
                            onChange={e => setAuthPassword(e.target.value)}
                        />
                    </div>
                )}
                <button type="submit" className="btn-auth">Login to Track Orders</button>
            </form>
        </div>
    );

    const renderAdminDashboard = () => (
        <div className="animate-fade-in admin-layout">
            <div style={{gridColumn: '1 / -1', display: 'flex', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1rem'}}>
                <button className="btn-auth" style={{marginTop: 0, padding: '0.5rem 1rem', width: 'fit-content', background: 'var(--border-color)', color: 'var(--text-primary)'}} onClick={() => setCurrentView('store')}>
                    <Icon name="arrow-left" size="18" /> Back to Store
                </button>
                <div style={{display: 'flex', gap: '0.5rem', background: 'var(--card-bg)', borderRadius: 'var(--radius-md)', padding: '0.25rem'}}>
                    <button
                        style={{padding: '0.5rem 1rem', border: 'none', background: adminViewTab === 'products' ? 'var(--accent-color)' : 'transparent', color: adminViewTab === 'products' ? 'white' : 'var(--text-primary)', borderRadius: 'var(--radius-sm)', fontWeight: 'bold', cursor: 'pointer'}}
                        onClick={() => setAdminViewTab('products')}>
                        Products
                    </button>
                    <button
                        style={{padding: '0.5rem 1rem', border: 'none', background: adminViewTab === 'orders' ? 'var(--accent-color)' : 'transparent', color: adminViewTab === 'orders' ? 'white' : 'var(--text-primary)', borderRadius: 'var(--radius-sm)', fontWeight: 'bold', cursor: 'pointer'}}
                        onClick={() => setAdminViewTab('orders')}>
                        Orders
                    </button>
                    <button
                        style={{padding: '0.5rem 1rem', border: 'none', background: adminViewTab === 'income' ? '#059669' : 'transparent', color: adminViewTab === 'income' ? 'white' : 'var(--text-primary)', borderRadius: 'var(--radius-sm)', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem'}}
                        onClick={() => setAdminViewTab('income')}>
                        <Icon name="trending-up" size={16} /> Income & Margin
                    </button>
                </div>
            </div>

            {adminViewTab === 'products' ? (
                <>
                    <div className="admin-panel">
                        <div className="admin-header">
                            <h2 className="admin-title">
                                <Icon name={editingProductId ? "edit" : "plus-circle"} /> {editingProductId ? "Edit Product" : "Add New Product"}
                            </h2>
                        </div>
                        <form onSubmit={handleSaveProduct}>
                            <div className="form-group">
                                <label className="form-label">Product Title</label>
                                <input type="text" className="form-input" required
                                    value={newProduct.title} onChange={e => setNewProduct({...newProduct, title: e.target.value})} />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Category</label>
                                <select className="form-input" value={newProduct.category} onChange={e => setNewProduct({...newProduct, category: e.target.value})}>
                                    <option value="Electronics">Electronics</option>
                                    <option value="Fashion">Fashion</option>
                                    <option value="Home & Kitchen">Home & Kitchen</option>
                                    <option value="Others">Others</option>
                                </select>
                            </div>
                            <div className="form-grid" style={{gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))'}}>
                                <div className="form-group">
                                    <label className="form-label">Selling Price</label>
                                    <div style={{position:'relative'}}>
                                        <span style={{position:'absolute',left:'0.75rem',top:'50%',transform:'translateY(-50%)',color:'var(--text-secondary)',pointerEvents:'none',fontWeight:'600'}}>₹</span>
                                        <input type="text" className="form-input" required placeholder="e.g. 500"
                                            style={{paddingLeft:'1.75rem'}}
                                            value={newProduct.price} onChange={e => setNewProduct({...newProduct, price: e.target.value.replace(/[^0-9.]/g,'')})} />
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Wholesale / Cost</label>
                                    <div style={{position:'relative'}}>
                                        <span style={{position:'absolute',left:'0.75rem',top:'50%',transform:'translateY(-50%)',color:'var(--text-secondary)',pointerEvents:'none',fontWeight:'600'}}>₹</span>
                                        <input type="text" className="form-input" placeholder="e.g. 350"
                                            style={{paddingLeft:'1.75rem'}}
                                            value={newProduct.wholesalePrice || ""} onChange={e => setNewProduct({...newProduct, wholesalePrice: e.target.value.replace(/[^0-9.]/g,'')})} />
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">MRP</label>
                                    <div style={{position:'relative'}}>
                                        <span style={{position:'absolute',left:'0.75rem',top:'50%',transform:'translateY(-50%)',color:'var(--text-secondary)',pointerEvents:'none',fontWeight:'600'}}>₹</span>
                                        <input type="text" className="form-input" placeholder="e.g. 999"
                                            style={{paddingLeft:'1.75rem'}}
                                            value={newProduct.mrp} onChange={e => setNewProduct({...newProduct, mrp: e.target.value.replace(/[^0-9.]/g,'')})} />
                                    </div>
                                </div>
                            </div>
                            {(() => {
                                const sPrice = parseFloat(String(newProduct.price || '').replace(/[^0-9.]/g, '')) || 0;
                                const wPrice = parseFloat(String(newProduct.wholesalePrice || '').replace(/[^0-9.]/g, '')) || 0;
                                if (sPrice > 0 && wPrice > 0) {
                                    const margin = sPrice - wPrice;
                                    const marginPct = ((margin / sPrice) * 100).toFixed(1);
                                    const isProfit = margin >= 0;
                                    return (
                                        <div style={{
                                            background: isProfit ? '#ecfdf5' : '#fef2f2',
                                            border: '1px solid ' + (isProfit ? '#a7f3d0' : '#fecaca'),
                                            borderRadius: 'var(--radius-sm)',
                                            padding: '0.65rem 0.9rem',
                                            marginBottom: '1rem',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            fontSize: '0.85rem'
                                        }}>
                                            <div style={{color: isProfit ? '#065f46' : '#991b1b', fontWeight: '600'}}>
                                                Expected Margin (Profit per piece):
                                            </div>
                                            <div style={{color: isProfit ? '#059669' : '#dc2626', fontWeight: '700', fontSize: '0.95rem'}}>
                                                ₹{margin.toFixed(2)} ({marginPct}%)
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })()}
                            <div className="form-group">
                                <label className="form-label">Product Images (Select multiple from Gallery)</label>
                                <input type="file" id="image-upload-input" accept="image/*" multiple className="form-input" style={{padding: '0.5rem'}} required={(!newProduct.images || newProduct.images.length === 0) && !newProduct.image} onChange={handleImageUpload} />
                                {newProduct.images && newProduct.images.length > 0 ? (
                                    <div className="admin-image-previews">
                                        {newProduct.images.map((imgSrc, idx) => (
                                            <div key={idx} className="admin-image-preview-card">
                                                <img src={imgSrc} alt="Preview" />
                                                <button type="button" className="admin-image-remove" onClick={() => {
                                                    setNewProduct(prev => {
                                                        const filtered = prev.images.filter((_, i) => i !== idx);
                                                        return { ...prev, images: filtered, image: filtered.length > 0 ? filtered[0] : "" };
                                                    });
                                                }}>✕</button>
                                            </div>
                                        ))}
                                    </div>
                                ) : newProduct.image && (
                                    <div className="admin-image-previews">
                                        <div className="admin-image-preview-card">
                                            <img src={newProduct.image} alt="Preview" />
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="form-group">
                                <label className="form-label">Product Description</label>
                                <textarea className="form-input" rows="4" required
                                    value={newProduct.description} onChange={e => setNewProduct({...newProduct, description: e.target.value})}></textarea>
                            </div>
                            <div style={{display: 'flex', gap: '1rem', marginTop: '1rem'}}>
                                <button type="submit" className="btn-auth" style={{marginTop: 0, flex: 1}} disabled={isSavingProduct || isUploadingImage}>
                                    {isSavingProduct ? "Saving..." : isUploadingImage ? "Uploading Image..." : (editingProductId ? "Update Product" : "Publish to Database")}
                                </button>
                                {editingProductId && (
                                    <button type="button" className="btn-auth" style={{marginTop: 0, flex: 1, background: 'var(--border-color)', color: 'var(--text-primary)'}} onClick={() => {
                                        setNewProduct({ title: "", price: "", mrp: "", wholesalePrice: "", image: "", images: [], description: "", category: "Fashion" });
                                        setEditingProductId(null);
                                        const fileInput = document.getElementById('image-upload-input');
                                        if (fileInput) fileInput.value = '';
                                    }}>Cancel Edit</button>
                                )}
                            </div>
                        </form>
                    </div>

                    <div className="admin-list">
                        <div className="admin-header">
                            <h2 className="admin-title">
                                <Icon name="database" /> Cloud Database
                            </h2>
                            <span style={{color: 'var(--text-secondary)', fontSize: '0.9rem'}}>{products ? products.length : 0} Items</span>
                        </div>

                        <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
                            {products === null ? (
                                <p style={{color: 'var(--accent-color)'}}>Loading from Firebase...</p>
                            ) : products.length === 0 ? (
                                <p style={{color: 'var(--text-secondary)'}}>Database is empty.</p>
                            ) : (
                                products.map(prod => (
                                    <div className="admin-product-item" key={prod.id}>
                                        <img src={prod.image} className="admin-product-img" alt={prod.title} />
                                        <div className="admin-product-info">
                                            <div style={{fontWeight: '500', fontSize: '0.9rem', marginBottom: '0.25rem', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>{prod.title}</div>
                                            <div style={{display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap'}}>
                                                <span style={{color: 'var(--accent-color)', fontSize: '0.9rem', fontWeight: '600'}}>Sell: ₹{String(prod.price||'').replace(/[^0-9.]/g,'')}</span>
                                                {prod.wholesalePrice && (
                                                    <span style={{color: 'var(--text-secondary)', fontSize: '0.8rem'}}>Cost: ₹{prod.wholesalePrice}</span>
                                                )}
                                                {(() => {
                                                    const sp = parseFloat(String(prod.price || '').replace(/[^0-9.]/g, '')) || 0;
                                                    const wp = parseFloat(String(prod.wholesalePrice || '').replace(/[^0-9.]/g, '')) || 0;
                                                    if (sp > 0 && wp > 0) {
                                                        const m = sp - wp;
                                                        return (
                                                            <span style={{
                                                                fontSize: '0.75rem',
                                                                fontWeight: '700',
                                                                color: m >= 0 ? '#059669' : '#dc2626',
                                                                background: m >= 0 ? '#ecfdf5' : '#fef2f2',
                                                                padding: '1px 6px',
                                                                borderRadius: '4px'
                                                            }}>
                                                                Margin: ₹{m.toFixed(0)}
                                                            </span>
                                                        );
                                                    }
                                                    return null;
                                                })()}
                                            </div>
                                        </div>
                                        <div className="admin-product-actions">
                                            <button className="btn-icon" onClick={() => handleEditProduct(prod)} title="Edit Product">
                                                <Icon name="edit" size="18" />
                                            </button>
                                            <button className="btn-icon" onClick={() => handleDeleteProduct(prod.id)} title="Delete Product">
                                                <Icon name="trash-2" size="18" />
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </>
            ) : adminViewTab === 'orders' ? (
                <div style={{gridColumn: '1 / -1', background: 'var(--card-bg)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', padding: '1.5rem'}}>
                    <div className="admin-header" style={{flexDirection: 'column', alignItems: 'flex-start', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.5rem'}}>
                        <h2 className="admin-title">
                            <Icon name="package" /> Order Management
                        </h2>
                        <div className="search-container" style={{display: 'flex', width: '100%', maxWidth: '400px', margin: 0}}>
                            <Icon name="search" size="18" className="search-icon" />
                            <input type="text" className="search-input" placeholder="Search by Order ID..." value={adminSearchTerm} onChange={e => setAdminSearchTerm(e.target.value)} />
                        </div>
                    </div>

                    <div style={{marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem'}}>
                        {allOrders === null ? (
                            <p>Loading orders...</p>
                        ) : allOrders.length === 0 ? (
                            <p>No orders found.</p>
                        ) : (
                            allOrders
                                .filter(o => o.orderId && o.orderId.toLowerCase().includes(adminSearchTerm.toLowerCase()))
                                .map(order => (
                                    <div key={order.id} style={{border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '1.5rem', display: 'flex', flexWrap: 'wrap', gap: '2rem', justifyContent: 'space-between'}}>
                                        <div style={{flex: '1 1 300px'}}>
                                            <div style={{fontWeight: '700', fontSize: '1.1rem', marginBottom: '0.5rem'}}>{order.orderId}</div>
                                            <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '0.5rem'}}>{order.timestamp ? new Date(order.timestamp.toDate()).toLocaleString() : 'Just now'}</div>
                                            <div style={{marginTop: '1rem'}}>
                                                <b>Customer:</b> {order.name}<br/>
                                                <b>Phone:</b> {order.phone}<br/>
                                                <b>Email:</b> {order.email}<br/>
                                                <b>Address:</b> {order.address}
                                            </div>
                                            <div style={{marginTop: '1rem', padding: '0.5rem', background: 'rgba(0,0,0,0.03)', borderRadius: 'var(--radius-sm)'}}>
                                                <b>Items:</b> {order.products}
                                            </div>
                                        </div>
                                        <div style={{flex: '0 0 200px', display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'flex-end'}}>
                                            <div style={{fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--accent-color)'}}>₹{order.total}</div>

                                            <div style={{width: '100%'}}>
                                                <label style={{fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem'}}>Update Status:</label>
                                                <select
                                                    style={{width: '100%', padding: '0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', background: 'white'}}
                                                    value={order.status || 'Pending'}
                                                    onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                                                >
                                                    <option value="Pending">Pending</option>
                                                    <option value="Processing">Processing</option>
                                                    <option value="Order Confirmed">Order Confirmed</option>
                                                    <option value="Shipped">Shipped</option>
                                                    <option value="Out For Delivery">Out For Delivery</option>
                                                    <option value="Delivered">Delivered</option>
                                                    <option value="Cancellation Requested">Cancellation Requested</option>
                                                    <option value="Cancelled">Cancelled</option>
                                                    <option value="Return Requested">Return Requested</option>
                                                    <option value="Return Accepted">Return Accepted</option>
                                                    <option value="Return Rejected">Return Rejected</option>
                                                    <option value="Returned">Returned</option>
                                                </select>
                                            </div>
                                            <div style={{display: 'flex', gap: '0.5rem', width: '100%', marginTop: '0.5rem'}}>
                                                <button
                                                    style={{flex: 1, padding: '0.5rem', background: 'var(--card-bg)', border: '1px solid var(--accent-color)', color: 'var(--accent-color)', borderRadius: 'var(--radius-sm)', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem'}}
                                                    onClick={() => setSelectedReceiptOrder(order)}
                                                >
                                                    View Receipt
                                                </button>
                                                <button
                                                    style={{flex: 1, padding: '0.5rem', background: '#fef2f2', border: '1px solid #ef4444', color: '#ef4444', borderRadius: 'var(--radius-sm)', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem'}}
                                                    onClick={() => handleAdminDeleteOrder(order.id)}
                                                >
                                                    Delete Order
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                            ))
                        )}
                    </div>
                </div>
            ) : (
                /* INCOME & MARGIN TAB */
                <div style={{gridColumn: '1 / -1', background: 'var(--card-bg)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', padding: '1.5rem'}}>
                    <div className="admin-header" style={{borderBottom: '1px solid var(--border-color)', paddingBottom: '1.25rem', marginBottom: '1.5rem'}}>
                        <div>
                            <h2 className="admin-title" style={{color: '#059669', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                                <Icon name="wallet" size={24} /> Financials & Margin Analytics
                            </h2>
                            <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0 0'}}>
                                Confidential resale profit overview (Visible only to Admin)
                            </p>
                        </div>
                    </div>

                    {(() => {
                        if (!allOrders) {
                            return <div style={{textAlign: 'center', padding: '3rem 0', color: 'var(--text-secondary)'}}>Loading analytics...</div>;
                        }

                        let totalGrossSales = 0;
                        let totalWholesaleCost = 0;
                        let totalEstimatedMargin = 0;
                        let validOrdersCount = 0;
                        let deliveredProfit = 0;
                        let deliveredSales = 0;

                        const enrichedOrders = allOrders.map(order => {
                            const status = (order.status || 'Pending').toLowerCase();
                            const isCancelled = status.includes('cancel') || status.includes('return') || status === 'cancelled';
                            const orderTotal = parseFloat(String(order.total || 0).replace(/[^0-9.]/g, '')) || 0;

                            let orderWholesaleCost = 0;
                            const pIds = (order.productIds || []).map(String);
                            const pStr = order.products || '';

                            // Robust regex parsing: items formatted as "Title (xQuantity)"
                            const parsedItems = [];
                            const re = /(.+?)\s*\(x(\d+)\)(?:,\s*|$)/g;
                            let match;
                            while ((match = re.exec(pStr)) !== null) {
                                parsedItems.push({ title: match[1].trim(), qty: parseInt(match[2], 10) || 1 });
                            }
                            if (parsedItems.length === 0 && pStr) {
                                parsedItems.push({ title: pStr.trim(), qty: 1 });
                            }

                            parsedItems.forEach((item, idx) => {
                                const qty = item.qty || 1;
                                const pId = pIds[idx] || null;

                                let matched = null;
                                if (pId && products) {
                                    matched = products.find(p => String(p.id) === pId);
                                }
                                if (!matched && item.title && products) {
                                    const cleanTitle = item.title.toLowerCase().trim();
                                    matched = products.find(p => (p.title || p.name || '').toLowerCase().trim() === cleanTitle);
                                    if (!matched) {
                                        matched = products.find(p => {
                                            const t = (p.title || p.name || '').toLowerCase().trim();
                                            return t && (t === cleanTitle || t.startsWith(cleanTitle) || cleanTitle.startsWith(t));
                                        });
                                    }
                                }

                                if (matched && matched.wholesalePrice) {
                                    const unitCost = parseFloat(String(matched.wholesalePrice).replace(/[^0-9.]/g, '')) || 0;
                                    orderWholesaleCost += unitCost * qty;
                                }
                            });

                            const orderMargin = orderTotal - orderWholesaleCost;

                            if (!isCancelled) {
                                totalGrossSales += orderTotal;
                                totalWholesaleCost += orderWholesaleCost;
                                totalEstimatedMargin += orderMargin;
                                validOrdersCount += 1;

                                if (status === 'delivered') {
                                    deliveredProfit += orderMargin;
                                    deliveredSales += orderTotal;
                                }
                            }

                            return {
                                ...order,
                                isCancelled,
                                orderTotal,
                                orderWholesaleCost,
                                orderMargin
                            };
                        });

                        const marginPercentage = totalGrossSales > 0 ? ((totalEstimatedMargin / totalGrossSales) * 100).toFixed(1) : 0;

                        return (
                            <div>
                                {/* Metric Cards */}
                                <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                                    gap: '1rem',
                                    marginBottom: '2rem'
                                }}>
                                    {/* Card 1: Total Gross Income */}
                                    <div style={{
                                        background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                                        border: '1px solid #bfdbfe',
                                        borderRadius: 'var(--radius-md)',
                                        padding: '1.25rem'
                                    }}>
                                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem'}}>
                                            <span style={{fontSize: '0.85rem', fontWeight: '600', color: '#1e40af'}}>Total Sales (Gross Income)</span>
                                            <Icon name="dollar-sign" size={18} stroke="#1e40af" />
                                        </div>
                                        <div style={{fontSize: '1.75rem', fontWeight: '800', color: '#1e3a8a', lineHeight: 1.2}}>
                                            ₹{totalGrossSales.toLocaleString('en-IN', {minimumFractionDigits: 0, maximumFractionDigits: 2})}
                                        </div>
                                        <div style={{fontSize: '0.75rem', color: '#3b82f6', marginTop: '0.4rem'}}>
                                            From {validOrdersCount} active customer orders
                                        </div>
                                    </div>

                                    {/* Card 2: Total Margin (Net Profit) */}
                                    <div style={{
                                        background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
                                        border: '1px solid #a7f3d0',
                                        borderRadius: 'var(--radius-md)',
                                        padding: '1.25rem'
                                    }}>
                                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem'}}>
                                            <span style={{fontSize: '0.85rem', fontWeight: '600', color: '#065f46'}}>Total Net Profit (Margin)</span>
                                            <Icon name="trending-up" size={18} stroke="#065f46" />
                                        </div>
                                        <div style={{fontSize: '1.75rem', fontWeight: '800', color: '#047857', lineHeight: 1.2}}>
                                            ₹{totalEstimatedMargin.toLocaleString('en-IN', {minimumFractionDigits: 0, maximumFractionDigits: 2})}
                                        </div>
                                        <div style={{fontSize: '0.75rem', color: '#059669', marginTop: '0.4rem', fontWeight: '600'}}>
                                            Overall Margin: {marginPercentage}%
                                        </div>
                                    </div>

                                    {/* Card 3: Total Wholesale Purchase Cost */}
                                    <div style={{
                                        background: 'linear-gradient(135deg, #fefce8 0%, #fef08a 100%)',
                                        border: '1px solid #fde047',
                                        borderRadius: 'var(--radius-md)',
                                        padding: '1.25rem'
                                    }}>
                                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem'}}>
                                            <span style={{fontSize: '0.85rem', fontWeight: '600', color: '#854d0e'}}>Total Wholesale Cost</span>
                                            <Icon name="shopping-bag" size={18} stroke="#854d0e" />
                                        </div>
                                        <div style={{fontSize: '1.75rem', fontWeight: '800', color: '#713f12', lineHeight: 1.2}}>
                                            ₹{totalWholesaleCost.toLocaleString('en-IN', {minimumFractionDigits: 0, maximumFractionDigits: 2})}
                                        </div>
                                        <div style={{fontSize: '0.75rem', color: '#a16207', marginTop: '0.4rem'}}>
                                            Base cost paid to supplier/vendor
                                        </div>
                                    </div>

                                    {/* Card 4: Delivered Realized Profit */}
                                    <div style={{
                                        background: 'linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%)',
                                        border: '1px solid #d8b4fe',
                                        borderRadius: 'var(--radius-md)',
                                        padding: '1.25rem'
                                    }}>
                                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem'}}>
                                            <span style={{fontSize: '0.85rem', fontWeight: '600', color: '#6b21a8'}}>Delivered & Realized Profit</span>
                                            <Icon name="check-circle" size={18} stroke="#6b21a8" />
                                        </div>
                                        <div style={{fontSize: '1.75rem', fontWeight: '800', color: '#581c87', lineHeight: 1.2}}>
                                            ₹{deliveredProfit.toLocaleString('en-IN', {minimumFractionDigits: 0, maximumFractionDigits: 2})}
                                        </div>
                                        <div style={{fontSize: '0.75rem', color: '#7e22ce', marginTop: '0.4rem'}}>
                                            Sales: ₹{deliveredSales.toFixed(0)}
                                        </div>
                                    </div>
                                </div>

                                {/* Product Profit Margins Quick Breakdown */}
                                <div style={{marginBottom: '2rem'}}>
                                    <h3 style={{fontSize: '1.05rem', fontWeight: '700', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                                        <Icon name="tag" size={18} style={{color: 'var(--accent-color)'}} /> Product Profit Breakdown (Per Unit)
                                    </h3>
                                    <div style={{overflowX: 'auto'}}>
                                        <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', textAlign: 'left'}}>
                                            <thead>
                                                <tr style={{background: 'rgba(0,0,0,0.03)', borderBottom: '2px solid var(--border-color)'}}>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Product</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Selling Price</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Wholesale Cost</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Your Margin</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Margin %</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {products && products.length > 0 ? (
                                                    products.map(p => {
                                                        const sp = parseFloat(String(p.price || 0).replace(/[^0-9.]/g, '')) || 0;
                                                        const wp = parseFloat(String(p.wholesalePrice || 0).replace(/[^0-9.]/g, '')) || 0;
                                                        const m = sp - wp;
                                                        const mp = sp > 0 ? ((m / sp) * 100).toFixed(1) : 0;
                                                        return (
                                                            <tr key={p.id} style={{borderBottom: '1px solid var(--border-color)'}}>
                                                                <td style={{padding: '0.65rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                                                                    <img src={p.image || 'logo.jpg'} style={{width: '32px', height: '32px', objectFit: 'cover', borderRadius: '4px'}} onError={e => { e.target.src = 'logo.jpg'; }} />
                                                                    <span style={{fontWeight: '600'}}>{p.title}</span>
                                                                </td>
                                                                <td style={{padding: '0.65rem 0.75rem', fontWeight: '600'}}>₹{sp}</td>
                                                                <td style={{padding: '0.65rem 0.75rem', color: wp > 0 ? 'var(--text-primary)' : '#9ca3af'}}>
                                                                    {wp > 0 ? '₹' + wp : 'Not set'}
                                                                </td>
                                                                <td style={{padding: '0.65rem 0.75rem', fontWeight: '700', color: m >= 0 ? '#059669' : '#dc2626'}}>
                                                                    ₹{m.toFixed(0)}
                                                                </td>
                                                                <td style={{padding: '0.65rem 0.75rem'}}>
                                                                    <span style={{
                                                                        padding: '2px 8px',
                                                                        borderRadius: '4px',
                                                                        background: m >= 0 ? '#ecfdf5' : '#fef2f2',
                                                                        color: m >= 0 ? '#065f46' : '#991b1b',
                                                                        fontWeight: '700',
                                                                        fontSize: '0.8rem'
                                                                    }}>
                                                                        {mp}%
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })
                                                ) : (
                                                    <tr><td colSpan="5" style={{padding: '1rem', textAlign: 'center', color: '#9ca3af'}}>No products found.</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                {/* Order by Order Financial Breakdown */}
                                <div>
                                    <h3 style={{fontSize: '1.05rem', fontWeight: '700', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                                        <Icon name="list" size={18} style={{color: '#059669'}} /> Order Margin History
                                    </h3>
                                    <div style={{overflowX: 'auto'}}>
                                        <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', textAlign: 'left'}}>
                                            <thead>
                                                <tr style={{background: 'rgba(0,0,0,0.03)', borderBottom: '2px solid var(--border-color)'}}>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Order ID</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Status</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Customer</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Order Total</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Est. Wholesale</th>
                                                    <th style={{padding: '0.65rem 0.75rem'}}>Net Profit</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {enrichedOrders.length === 0 ? (
                                                    <tr><td colSpan="6" style={{padding: '1.5rem', textAlign: 'center', color: '#9ca3af'}}>No orders recorded yet.</td></tr>
                                                ) : (
                                                    enrichedOrders.map(ord => (
                                                        <tr key={ord.id} style={{
                                                            borderBottom: '1px solid var(--border-color)',
                                                            opacity: ord.isCancelled ? 0.6 : 1,
                                                            background: ord.isCancelled ? '#fafafa' : 'transparent'
                                                        }}>
                                                            <td style={{padding: '0.65rem 0.75rem', fontWeight: '600'}}>
                                                                {ord.orderId}
                                                            </td>
                                                            <td style={{padding: '0.65rem 0.75rem'}}>
                                                                <span style={{
                                                                    fontSize: '0.75rem',
                                                                    padding: '2px 6px',
                                                                    borderRadius: '4px',
                                                                    fontWeight: '600',
                                                                    background: ord.isCancelled ? '#fee2e2' : (ord.status === 'Delivered' ? '#dcfce7' : '#fef9c3'),
                                                                    color: ord.isCancelled ? '#991b1b' : (ord.status === 'Delivered' ? '#166534' : '#854d0e')
                                                                }}>
                                                                    {ord.status || 'Pending'}
                                                                </span>
                                                            </td>
                                                            <td style={{padding: '0.65rem 0.75rem'}}>{ord.name || 'Customer'}</td>
                                                            <td style={{padding: '0.65rem 0.75rem', fontWeight: '700'}}>₹{ord.orderTotal}</td>
                                                            <td style={{padding: '0.65rem 0.75rem', color: 'var(--text-secondary)'}}>₹{ord.orderWholesaleCost.toFixed(0)}</td>
                                                            <td style={{padding: '0.65rem 0.75rem', fontWeight: '800', color: ord.isCancelled ? '#9ca3af' : (ord.orderMargin >= 0 ? '#059669' : '#dc2626')}}>
                                                                {ord.isCancelled ? '₹0 (Cancelled)' : '₹' + ord.orderMargin.toFixed(0)}
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </div>
            )}
        </div>
    );

    // Helper to get consistent realistic rating and review count for products
    const getProductRatingData = (prod) => {
        if (!prod) return { rating: "4.5", reviews: 128 };
        let idHash = 0;
        const str = String(prod.id || prod.title || "product");
        for (let i = 0; i < str.length; i++) {
            idHash = (idHash * 31 + str.charCodeAt(i)) % 1000;
        }
        const defaultReviews = 50 + (Math.abs(idHash) % 150); // e.g. 50 to 199
        const defaultRating = (4.2 + ((Math.abs(idHash) % 6) * 0.1)).toFixed(1); // 4.2 to 4.7

        const reviews = (prod.reviews && prod.reviews !== "0" && prod.reviews !== 0)
            ? prod.reviews
            : defaultReviews;

        const rating = (prod.rating && prod.rating !== 0 && prod.rating !== "0")
            ? String(prod.rating)
            : defaultRating;

        return { rating, reviews };
    };

    const renderStarIcons = (rating, size = 14) => {
        const num = parseFloat(rating) || 0;
        const stars = [];
        for (let i = 1; i <= 5; i++) {
            if (i <= num) {
                stars.push(<Icon key={i} name="star" size={size} fill="currentColor" stroke="currentColor" />);
            } else if (i - 0.5 <= num) {
                stars.push(<Icon key={i} name="star-half" size={size} fill="currentColor" stroke="currentColor" />);
            } else {
                stars.push(<Icon key={i} name="star" size={size} fill="none" stroke="currentColor" />);
            }
        }
        return stars;
    };

    const renderStore = () => {
        const displayedProducts = (products || []).filter(p => selectedCategory === 'All' || p.category === selectedCategory);

        return (
        <div className="animate-fade-in store-layout">
            <div className="main-content">
                <div className="promotional-banner">
                    <span className="promo-tag">Mega Sale</span>
                    <h2 className="promo-title">Up to 60% Off</h2>
                    <p className="promo-desc">On Selected Premium Products. Limited time offer!</p>
                    <button className="promo-btn">Shop Now</button>
                </div>

                <div className="home-categories">
                    {['All', 'Electronics', 'Fashion', 'Home & Kitchen', 'Others'].map((cat, idx) => (
                        <div key={cat} className="home-category-item" onClick={() => setSelectedCategory(cat)}>
                            <div className="home-category-icon" style={{ borderColor: selectedCategory === cat ? 'var(--accent-color)' : 'var(--border-color)' }}>
                                <Icon name={cat === 'All' ? 'grid' : cat === 'Electronics' ? 'smartphone' : cat === 'Fashion' ? 'shirt' : cat === 'Home & Kitchen' ? 'home' : 'package'} size="24" />
                            </div>
                            <span className="home-category-name" style={{ color: selectedCategory === cat ? 'var(--accent-color)' : 'var(--text-primary)' }}>{cat}</span>
                        </div>
                    ))}
                </div>

                <div className="section-header">
                    <h2 className="section-title">Trending Products</h2>
                    <a href="#" className="view-all">View All</a>
                </div>

                {products === null ? (
                    <div style={{textAlign: 'center', padding: '4rem 0', color: 'var(--accent-color)'}}>
                        <Icon name="loader" size="48" style={{animation: 'spin 2s linear infinite', marginBottom: '1rem'}} />
                        <p>Loading products from cloud...</p>
                        <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
                    </div>
                ) : displayedProducts.length === 0 ? (
                    <div style={{textAlign: 'center', padding: '4rem 0', color: 'var(--text-secondary)'}}>
                        <Icon name="package-open" size="48" style={{opacity: 0.5, marginBottom: '1rem'}} />
                        <p>No products available right now.</p>
                        {currentUser && currentUser.role === 'admin' && (
                            <p style={{marginTop: '1rem', color: 'var(--accent-color)', cursor: 'pointer'}} onClick={() => setCurrentView('admin')}>Go to Dashboard to add products</p>
                        )}
                    </div>
                ) : (
                    <div className="product-grid">
                        {displayedProducts.map(prod => {
                            const priceVal = parseInt((prod.price || "0").replace(/[^0-9]/g, ''));
                            const mrpVal = parseInt((prod.mrp || "0").replace(/[^0-9]/g, ''));
                            const hasDiscount = mrpVal > priceVal;
                            const discountPercent = hasDiscount ? Math.round(((mrpVal - priceVal) / mrpVal) * 100) : 0;
                            const ratingData = getProductRatingData(prod);

                            return (
                            <div className="product-card" key={prod.id} onClick={() => {
                                setSelectedProduct(prod);
                                setCurrentView('product');
                                window.scrollTo(0,0);
                            }}>
                                {hasDiscount && <span className="badge-sale">-{discountPercent}%</span>}
                                <div className="card-img-container" style={{ position: 'relative' }}>
                                    <img src={prod.image} alt={prod.title} className="card-img" />
                                    <button
                                        type="button"
                                        title="Share Product"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleShareProduct(prod);
                                        }}
                                        style={{
                                            position: 'absolute',
                                            top: '8px',
                                            right: '8px',
                                            background: 'rgba(255, 255, 255, 0.92)',
                                            border: 'none',
                                            borderRadius: '50%',
                                            width: '32px',
                                            height: '32px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            cursor: 'pointer',
                                            boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                                            zIndex: 3,
                                            color: '#1e293b'
                                        }}
                                    >
                                        <Icon name="share-2" size={15} />
                                    </button>
                                </div>
                                <div className="card-body">
                                    <h3 className="card-title">{prod.title}</h3>
                                    <div className="card-rating">
                                        <div style={{display: 'flex', color: 'var(--star-color)', marginRight: '4px'}}>
                                            {renderStarIcons(ratingData.rating, 13)}
                                        </div>
                                        <span style={{fontWeight: '600', fontSize: '0.8rem', color: 'var(--text-primary)'}}>{ratingData.rating}</span>
                                        <span className="rating-count">({ratingData.reviews})</span>
                                    </div>
                                    <div className="price-container">
                                        <span className="card-price">₹{String(prod.price||'').replace(/[^0-9.]/g,'')}</span>
                                        {hasDiscount && <span className="mrp-price">₹{String(prod.mrp||'').replace(/[^0-9.]/g,'')}</span>}
                                        {hasDiscount && <span className="discount-text">{discountPercent}% off</span>}
                                    </div>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
        );
    };

    const renderProductDetail = () => {
        if (!selectedProduct) {
            return (
                <div className="animate-fade-in" style={{ textAlign: 'center', padding: '6rem 1rem' }}>
                    <div style={{ width: '42px', height: '42px', border: '3px solid #e2e8f0', borderTop: '3px solid var(--accent-color)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 1.5rem auto' }}></div>
                    <h3 style={{ color: 'var(--text-primary)', marginBottom: '0.5rem', fontSize: '1.2rem', fontWeight: '600' }}>Loading Product Details...</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: '320px', margin: '0 auto' }}>Fetching the latest price, photos and reviews.</p>
                    <button
                        className="btn btn-continue"
                        style={{ marginTop: '1.5rem', width: 'auto', display: 'inline-block', padding: '0.6rem 1.5rem', fontSize: '0.9rem' }}
                        onClick={() => { setSelectedProduct(null); setCurrentView('store'); }}
                    >
                        Browse All Products
                    </button>
                    <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
                </div>
            );
        }

        const ratingData = getProductRatingData(selectedProduct);
        const baseCount = Number(ratingData.reviews) || 128;
        const baseRating = parseFloat(ratingData.rating) || 4.5;
        const realTotalRating = productReviews ? productReviews.reduce((sum, r) => sum + r.rating, 0) : 0;
        const realCount = productReviews ? productReviews.length : 0;

        const reviewCount = baseCount + realCount;
        const avgRating = (((baseRating * baseCount) + realTotalRating) / reviewCount).toFixed(1);

        const ratingDistribution = {
            5: Math.round(reviewCount * 0.65),
            4: Math.round(reviewCount * 0.22),
            3: Math.round(reviewCount * 0.08),
            2: Math.round(reviewCount * 0.03),
            1: Math.round(reviewCount * 0.02)
        };
        if (productReviews) {
            productReviews.forEach(r => {
                const ratingStr = String(r.rating);
                if (ratingDistribution[ratingStr] !== undefined) {
                    ratingDistribution[ratingStr]++;
                }
            });
        }
        const totalReviewsText = Math.round(reviewCount * 0.35) + realCount;

        const renderStars = (rating) => renderStarIcons(rating, 16);

        return (
            <div className="animate-fade-in">
                <div className="breadcrumb">
                    <span className="breadcrumb-link" onClick={() => setCurrentView('store')}>Home</span>
                    <Icon name="chevron-right" size="14" />
                    <span style={{color: 'var(--text-primary)'}}>Products</span>
                </div>

                <div className="product-container">
                    <div>
                        {(!selectedProduct.images || selectedProduct.images.length <= 1) ? (
                            <div className="main-image-container">
                                <img src={selectedProduct.image} alt="Product" className="main-image" />
                            </div>
                        ) : (
                            <div className="image-carousel-container">
                                <div
                                    className="image-carousel"
                                    onScroll={(e) => {
                                        const index = Math.round(e.target.scrollLeft / e.target.offsetWidth);
                                        setCurrentImageIndex(index);
                                    }}
                                >
                                    {selectedProduct.images.map((img, idx) => (
                                        <div className="carousel-slide" key={idx}>
                                            <img src={img} alt={`Product ${idx+1}`} />
                                        </div>
                                    ))}
                                </div>
                                <div className="carousel-indicators">
                                    {selectedProduct.images.map((_, idx) => (
                                        <div key={idx} className={`carousel-dot ${idx === currentImageIndex ? 'active' : ''}`} />
                                    ))}
                                </div>
                            </div>
                        )}
                        <div style={{display:'flex',alignItems:'center',gap:'0.75rem',margin:'0.75rem 0'}}>
                            <span style={{fontSize:'0.9rem',fontWeight:'600',color:'var(--text-secondary)'}}>Qty:</span>
                            <div style={{display:'flex',alignItems:'center',border:'1.5px solid var(--border-color)',borderRadius:'8px',overflow:'hidden'}}>
                                <button type="button"
                                    onClick={() => setProductQty(q => Math.max(1, q - 1))}
                                    style={{width:'36px',height:'36px',border:'none',background:'var(--card-bg)',fontSize:'1.2rem',cursor:'pointer',color:'var(--text-primary)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                                    −
                                </button>
                                <span style={{minWidth:'36px',textAlign:'center',fontWeight:'700',fontSize:'1rem',padding:'0 0.5rem'}}>{productQty}</span>
                                <button type="button"
                                    onClick={() => setProductQty(q => q + 1)}
                                    style={{width:'36px',height:'36px',border:'none',background:'var(--card-bg)',fontSize:'1.2rem',cursor:'pointer',color:'var(--accent-color)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                                    +
                                </button>
                            </div>
                        </div>
                        <div className="action-buttons">
                            <button className="btn btn-cart" onClick={handleAddToCart}>
                                <Icon name="shopping-cart" size="18" /> Add to Cart
                            </button>
                            <button className="btn btn-buy" onClick={() => handleBuyNow(selectedProduct)}>
                                <Icon name="zap" size="18" /> Buy Now
                            </button>
                        </div>
                    </div>
                    <div className="product-details">
                        <h1
                            className="product-title-large"
                            style={{ margin: '0 0 0.5rem 0', width: '100%', wordBreak: 'break-word', lineHeight: '1.35' }}
                        >
                            {selectedProduct.title}
                        </h1>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.5rem' }}>
                            <div className="card-rating" style={{ fontSize: '0.85rem', padding: '0', margin: '0' }}>
                                <div style={{ display: 'flex', color: 'var(--star-color)', alignItems: 'center', gap: '4px' }}>
                                    {avgRating > 0 && <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>{avgRating}</span>}
                                    <div style={{ display: 'flex' }}>
                                        {renderStars(avgRating)}
                                    </div>
                                </div>
                                <span className="rating-count" style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>({reviewCount} Ratings)</span>
                            </div>

                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                <button
                                    onClick={() => handleShareProduct(selectedProduct)}
                                    title="Share Product Link"
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        background: '#f1f5f9',
                                        border: '1px solid #cbd5e1',
                                        padding: '6px 12px',
                                        borderRadius: '20px',
                                        cursor: 'pointer',
                                        color: '#334155',
                                        fontWeight: '600',
                                        fontSize: '0.8rem'
                                    }}
                                >
                                    <Icon name="share-2" size={15} /> Share
                                </button>
                                <button
                                    onClick={() => handleWhatsAppShare(selectedProduct)}
                                    title="Share on WhatsApp"
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        background: '#25D366',
                                        color: '#ffffff',
                                        border: 'none',
                                        padding: '6px 12px',
                                        borderRadius: '20px',
                                        cursor: 'pointer',
                                        fontWeight: '600',
                                        fontSize: '0.8rem'
                                    }}
                                >
                                    <Icon name="message-circle" size={15} /> WhatsApp
                                </button>
                            </div>
                        </div>
                        <div className="divider"></div>
                        <div style={{display: 'flex', alignItems: 'baseline', gap: '1rem', margin: '0.5rem 0'}}>
                            <span className="price-large">₹{String(selectedProduct.price||'').replace(/[^0-9.]/g,'')}</span>
                            {selectedProduct.mrp && <span className="mrp-price" style={{fontSize: '1.1rem'}}>₹{String(selectedProduct.mrp||'').replace(/[^0-9.]/g,'')}</span>}
                        </div>
                        <div style={{color: 'var(--success-color)', fontSize: '0.9rem', fontWeight: '500'}}>Inclusive of all taxes</div>

                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: '#f4f6f8',
                            padding: '1rem',
                            borderRadius: 'var(--radius-md)',
                            marginTop: '1.25rem',
                            marginBottom: '1.25rem'
                        }}>
                            <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1}}>
                                <div style={{width: '40px', height: '40px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.5rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)'}}>
                                    <Icon name="tag" size="20" color="#10b981" />
                                </div>
                                <span style={{fontSize: '0.75rem', fontWeight: '600', color: '#4b5563', textAlign: 'center'}}>Lowest Price</span>
                            </div>
                            <div style={{width: '1px', height: '30px', background: '#d1d5db'}}></div>
                            <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1}}>
                                <div style={{width: '40px', height: '40px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.5rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)'}}>
                                    <Icon name="banknote" size="20" color="#10b981" />
                                </div>
                                <span style={{fontSize: '0.75rem', fontWeight: '600', color: '#4b5563', textAlign: 'center'}}>Cash on Delivery</span>
                            </div>
                            <div style={{width: '1px', height: '30px', background: '#d1d5db'}}></div>
                            <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1}}>
                                <div style={{width: '40px', height: '40px', borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.5rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)'}}>
                                    <Icon name="rotate-ccw" size="20" color="#10b981" />
                                </div>
                                <span style={{fontSize: '0.75rem', fontWeight: '600', color: '#4b5563', textAlign: 'center'}}>7-day Returns</span>
                            </div>
                        </div>

                        <div className="divider"></div>
                        <div style={{marginTop: '1rem'}}>
                            <div style={{fontSize: '1rem', fontWeight: '600', marginBottom: '0.5rem'}}>Product Description</div>
                            <p style={{fontSize: '0.95rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap'}}>
                                {selectedProduct.description}
                            </p>
                        </div>

                        <div className="divider"></div>
                        <div className="reviews-container">
                            <h2 style={{fontSize: '1.2rem', marginBottom: '1.5rem'}}>Product Ratings & Reviews</h2>

                            <div style={{display: 'flex', gap: '1rem', marginBottom: '2rem', alignItems: 'center', flexWrap: 'wrap'}}>
                                <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '120px'}}>
                                    <div style={{fontSize: '3rem', fontWeight: '700', color: '#059669', display: 'flex', alignItems: 'center', gap: '0.2rem', lineHeight: '1'}}>
                                        {avgRating} <Icon name="star" size="32" fill="#059669" color="#059669" style={{marginTop: '-2px'}} />
                                    </div>
                                    <div style={{fontSize: '0.85rem', color: '#6b7280', marginTop: '0.5rem', textAlign: 'center'}}>
                                        {reviewCount} Ratings,<br/>{totalReviewsText} Reviews
                                    </div>
                                </div>
                                <div style={{flex: 1, minWidth: '200px', padding: '0 1rem'}}>
                                    {[5, 4, 3, 2, 1].map(star => {
                                        const count = ratingDistribution[star];
                                        const percentage = reviewCount > 0 ? (count / reviewCount) * 100 : 0;
                                        return (
                                            <div key={star} style={{display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.4rem'}}>
                                                <div style={{display: 'flex', alignItems: 'center', gap: '2px', width: '25px', justifyContent: 'flex-end'}}>
                                                    <span style={{fontSize: '0.85rem', color: '#4b5563', fontWeight: 'bold'}}>{star}</span>
                                                    <Icon name="star" size="12" fill="#4b5563" color="#4b5563" />
                                                </div>
                                                <div style={{flex: 1, background: '#e5e7eb', height: '6px', borderRadius: '3px', overflow: 'hidden'}}>
                                                    <div style={{width: `${percentage}%`, background: '#f59e0b', height: '100%', borderRadius: '3px'}}></div>
                                                </div>
                                                <span style={{width: '35px', fontSize: '0.8rem', color: '#6b7280'}}>{count}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="divider" style={{marginBottom: '1.5rem'}}></div>

                            {/* Review Form */}
                            {/* Review Form extracted to separate view */}

                            {/* Review List */}
                            {productReviews === null ? (
                                <p>Loading reviews...</p>
                            ) : productReviews.length === 0 ? (
                                <p style={{color: 'var(--text-secondary)'}}>No reviews yet. Be the first to review this product!</p>
                            ) : (
                                <div>
                                    {productReviews.map(review => {
                                        const rName = review.userName || "Customer";
                                        return (
                                        <div key={review.id} className="review-card">
                                            <div className="review-header" style={{justifyContent: 'flex-start', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem', flexWrap: 'wrap'}}>
                                                <div className="review-avatar" style={{background: 'var(--accent-light)', color: 'var(--accent-color)'}}>
                                                    {rName.charAt(0).toUpperCase()}
                                                </div>
                                                <div className="review-user" style={{color: 'var(--text-primary)', fontSize: '0.95rem', fontWeight: '600', marginBottom: '0'}}>{rName}</div>
                                                {review.verifiedPurchase !== false && (
                                                    <span style={{display: 'inline-flex', alignItems: 'center', gap: '3px', color: '#059669', fontSize: '0.72rem', fontWeight: '600', background: '#ecfdf5', padding: '2px 6px', borderRadius: '4px', border: '1px solid #a7f3d0'}}>
                                                        <Icon name="check-circle" size={11} stroke="#059669" /> Verified Buyer
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem'}}>
                                                <span style={{background: '#059669', color: 'white', padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '2px'}}>
                                                    {review.rating}.0 <Icon name="star" size={10} fill="currentColor" />
                                                </span>
                                                <span className="review-date" style={{fontSize: '0.8rem', color: '#9ca3af'}}>
                                                    • Posted on {review.timestamp && review.timestamp.toDate ? review.timestamp.toDate().toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}) : 'Just now'}
                                                </span>
                                            </div>
                                            <div className="review-comment" style={{color: '#374151', marginBottom: '0.75rem', fontSize: '0.95rem'}}>{review.comment}</div>
                                            {review.photos && review.photos.length > 0 && (
                                                <div className="review-photos" style={{marginBottom: '0.75rem'}}>
                                                    {review.photos.map((photo, idx) => (
                                                        <img key={idx} src={photo} className="review-photo" alt="Customer uploaded" onClick={() => { /* Could implement fullscreen view */ }} />
                                                    ))}
                                                </div>
                                            )}
                                            <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#6b7280', fontSize: '0.9rem', cursor: 'pointer', marginTop: '0.5rem'}}>
                                                <Icon name="thumbs-up" size={16} /> Helpful ({review.helpfulCount || Math.floor(Math.random() * 50) + 1})
                                            </div>
                                        </div>
                                    )})}
                                </div>
                            )}

                            {/* Add Review Button - Shown ONLY to verified buyers */}
                            {canUserReview && (
                                <div style={{marginTop: '1.5rem', textAlign: 'center'}}>
                                    <button
                                        className="btn-auth"
                                        style={{
                                            width: 'auto',
                                            padding: '0.75rem 2rem',
                                            background: 'white',
                                            color: 'var(--accent-color)',
                                            border: '1.5px solid var(--accent-color)',
                                            fontWeight: '600',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '8px'
                                        }}
                                        onClick={() => {
                                            setReviewReturnView('product');
                                            setCurrentView('add_review');
                                        }}
                                    >
                                        <Icon name="edit-3" size={16} />
                                        Write a Review
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderAddReview = () => {
        if (!selectedProduct) {
            setCurrentView('home');
            return null;
        }
        return (
            <div className="page-container" style={{paddingBottom: '80px', paddingTop: 'env(safe-area-inset-top)'}}>
                <header className="header" style={{position: 'sticky', top: 0, zIndex: 100, background: 'var(--bg-color)'}}>
                    <div className="nav-actions">
                        <Icon name="arrow-left" size="24" className="icon-btn" onClick={() => setCurrentView(reviewReturnView || 'product')} />
                    </div>
                    <div className="logo">Write a Review</div>
                    <div className="nav-actions" style={{width: '24px'}}></div>
                </header>

                <div style={{padding: '1rem'}}>
                    <div style={{display: 'flex', gap: '1rem', marginBottom: '1.5rem', alignItems: 'center', background: 'var(--card-bg)', padding: '0.75rem', borderRadius: 'var(--radius-md)'}}>
                        <img src={(selectedProduct.images && selectedProduct.images[0]) || selectedProduct.image || 'logo.jpg'} alt={selectedProduct.title || selectedProduct.name} style={{width: '60px', height: '60px', objectFit: 'contain', borderRadius: '4px'}} />
                        <div style={{fontWeight: '600', fontSize: '0.95rem'}}>{selectedProduct.title || selectedProduct.name}</div>
                    </div>

                    <form className="review-form" onSubmit={handleSubmitReview} style={{background: 'white', border: '1px solid var(--border-color)', padding: '1.25rem', borderRadius: 'var(--radius-md)'}}>
                        <div style={{marginBottom: '1.5rem'}}>
                            <label style={{display: 'block', fontSize: '1rem', fontWeight: '600', marginBottom: '0.5rem'}}>Overall Rating</label>
                            <div className="star-selector" style={{margin: '0', display: 'flex', gap: '0.5rem'}}>
                                {[1,2,3,4,5].map(star => (
                                    <svg
                                        key={star}
                                        width="36"
                                        height="36"
                                        viewBox="0 0 24 24"
                                        fill={star <= (hoverRating || newReview.rating) ? 'var(--star-color)' : 'none'}
                                        stroke={star <= (hoverRating || newReview.rating) ? 'var(--star-color)' : '#9ca3af'}
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        style={{cursor: 'pointer', transition: 'all 0.15s ease-in-out'}}
                                        onClick={() => setNewReview({...newReview, rating: star})}
                                        onMouseEnter={() => setHoverRating(star)}
                                        onMouseLeave={() => setHoverRating(0)}
                                    >
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                    </svg>
                                ))}
                            </div>
                        </div>

                        <div style={{marginBottom: '1.5rem'}}>
                            <label style={{display: 'block', fontSize: '0.95rem', fontWeight: '500', marginBottom: '0.5rem'}}>Your Name</label>
                            <input type="text" className="form-input" placeholder="Enter your name" value={newReview.userName} onChange={e => setNewReview({...newReview, userName: e.target.value})} required style={{padding: '0.8rem'}} />
                        </div>

                        <div style={{marginBottom: '1.5rem'}}>
                            <label style={{display: 'block', fontSize: '0.95rem', fontWeight: '500', marginBottom: '0.5rem'}}>Detailed Review</label>
                            <textarea className="form-input" rows="4" placeholder="What did you like or dislike? What should other shoppers know?" value={newReview.comment} onChange={e => setNewReview({...newReview, comment: e.target.value})} required style={{padding: '0.8rem'}}></textarea>
                        </div>

                        <div style={{marginBottom: '2rem'}}>
                            <label style={{display: 'block', fontSize: '0.95rem', fontWeight: '500', marginBottom: '0.5rem'}}>Add Photos</label>
                            <label className="photo-upload-btn" style={{margin: '0', display: 'inline-flex', padding: '0.6rem 1rem'}}>
                                <Icon name="camera" size="18" /> Upload Images
                                <input type="file" multiple accept="image/*" style={{display: 'none'}} onChange={handleReviewPhotoUpload} />
                            </label>

                            {newReview.photos.length > 0 && (
                                <div className="review-photos" style={{marginTop: '1rem'}}>
                                    {newReview.photos.map((photo, idx) => (
                                        <div key={idx} style={{position: 'relative', display: 'inline-block', marginRight: '0.5rem'}}>
                                            <img src={photo} className="review-photo" style={{width: '70px', height: '70px', objectFit: 'cover', borderRadius: '8px'}} alt="Upload preview" />
                                            <button type="button" onClick={() => setNewReview(prev => ({...prev, photos: prev.photos.filter((_, i) => i !== idx)}))} style={{position: 'absolute', top: '-5px', right: '-5px', background: '#ef4444', color: 'white', borderRadius: '50%', width: '22px', height: '22px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px'}}>✕</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <button type="submit" className="btn-auth" style={{width: '100%', padding: '1rem', fontSize: '1rem', borderRadius: '8px'}} disabled={isSubmittingReview}>
                            {isSubmittingReview ? "Submitting..." : "Submit Review"}
                        </button>
                    </form>
                </div>
            </div>
        );
    };

    const renderCart = () => {
        const cartTotal = cart.reduce((total, item) => {
            const priceVal = parseInt(String(item.price||'0').replace(/[^\d]/g, ''), 10) || 0;
            return total + (priceVal * item.qty);
        }, 0);

        return (
            <div className="animate-fade-in store-layout" style={{ display: 'block' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                    <Icon name="shopping-cart" size="28" style={{color: 'var(--accent-color)'}} />
                    <h2 style={{ fontSize: '1.5rem' }}>Your Shopping Cart</h2>
                </div>
                {cart.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '4rem 0', color: 'var(--text-secondary)', background: 'var(--card-bg)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                        <Icon name="shopping-bag" size="48" style={{ opacity: 0.5, marginBottom: '1rem' }} />
                        <p style={{fontSize: '1.1rem', fontWeight: '500'}}>Your cart is empty.</p>
                        <button className="btn-continue" style={{ marginTop: '1.5rem' }} onClick={() => setCurrentView('store')}>
                            Continue Shopping
                        </button>
                    </div>
                ) : (
                    <div className="checkout-layout">
                        <div className="checkout-left">
                            {cart.map(item => (
                                <div key={item.id} className="admin-product-item" style={{ background: 'var(--card-bg)', padding: '1.5rem' }}>
                                    <img src={item.image} className="admin-product-img" alt={item.title} style={{ width: '80px', height: '80px' }} />
                                    <div className="admin-product-info">
                                        <div style={{ fontWeight: '500', fontSize: '1rem', marginBottom: '0.25rem' }}>{item.title}</div>
                                        <div style={{ color: 'var(--accent-color)', fontSize: '1.1rem', fontWeight: '600' }}>₹{String(item.price||'').replace(/[^0-9.]/g,'')}</div>
                                        <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginTop:'0.6rem' }}>
                                            <button type="button"
                                                onClick={() => handleUpdateCartQty(item.id, -1)}
                                                style={{width:'30px',height:'30px',border:'1.5px solid var(--border-color)',borderRadius:'6px',background:'var(--card-bg)',fontSize:'1.1rem',cursor:'pointer',color:'var(--text-primary)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                                                −
                                            </button>
                                            <span style={{fontWeight:'700',fontSize:'1rem',minWidth:'24px',textAlign:'center'}}>{item.qty}</span>
                                            <button type="button"
                                                onClick={() => handleUpdateCartQty(item.id, 1)}
                                                style={{width:'30px',height:'30px',border:'1.5px solid var(--border-color)',borderRadius:'6px',background:'var(--card-bg)',fontSize:'1.1rem',cursor:'pointer',color:'var(--accent-color)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                                                +
                                            </button>
                                        </div>
                                    </div>
                                    <div className="admin-product-actions">
                                        <button className="btn-icon" onClick={() => handleRemoveFromCart(item.id)} title="Remove from Cart">
                                            <Icon name="trash-2" size="20" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div>
                            <div className="checkout-summary">
                                <h3 style={{ marginBottom: '1.5rem', fontSize: '1.2rem' }}>Cart Summary</h3>
                                <div className="summary-item total">
                                    <span>Total:</span>
                                    <span>₹{cartTotal}</span>
                                </div>
                                <button className="btn btn-place-order" onClick={handleCartCheckout}>
                                    Proceed to Checkout
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const renderCheckout = () => {
        const itemsToCheckout = checkoutMode === 'single' ? (selectedProduct ? [{ ...selectedProduct, qty: productQty || 1 }] : []) : cart;
        if (itemsToCheckout.length === 0) return null;

        const orderTotal = itemsToCheckout.reduce((total, item) => {
            const priceVal = parseInt(String(item.price||'0').replace(/[^\d]/g, ''), 10) || 0;
            return total + (priceVal * item.qty);
        }, 0);

        return (
            <div className="animate-fade-in checkout-layout">
                <div className="checkout-left">
                    <h2 style={{fontSize: '1.5rem', marginBottom: '1.5rem'}}>Secure Checkout</h2>
                    <form onSubmit={handlePlaceOrder}>
                        {!isAddingNewAddress ? (
                            <div className="checkout-section">
                                <div className="checkout-title" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                                    <span><Icon name="map-pin" size="20" style={{color: 'var(--accent-color)'}} /> Saved Addresses</span>
                                    <button type="button" onClick={() => setIsAddingNewAddress(true)} style={{background: 'none', border: 'none', color: 'var(--accent-color)', fontWeight: '600', cursor: 'pointer', fontSize: '0.9rem'}}>+ Add New Address</button>
                                </div>
                                <div style={{display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem'}}>
                                    {savedAddresses.map((addr, idx) => (
                                        <div
                                            key={idx}
                                            onClick={() => setSelectedAddressIndex(idx)}
                                            style={{
                                                border: selectedAddressIndex === idx ? '2px solid var(--accent-color)' : '1px solid var(--border-color)',
                                                borderRadius: 'var(--radius-md)',
                                                padding: '1rem',
                                                cursor: 'pointer',
                                                background: selectedAddressIndex === idx ? 'rgba(0, 0, 0, 0.02)' : 'var(--card-bg)'
                                            }}
                                        >
                                            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem'}}>
                                                <div style={{flex: 1, minWidth: 0, paddingRight: '0.25rem'}}>
                                                    <div style={{fontWeight: '600', marginBottom: '0.25rem'}}>{addr.name}</div>
                                                    <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '0.5rem'}}>{addr.phone} {addr.email && `| ${addr.email}`}</div>
                                                    <div style={{fontSize: '0.9rem'}}>{addr.address1}</div>
                                                    {addr.address2 && <div style={{fontSize: '0.9rem'}}>{addr.address2}</div>}
                                                    <div style={{fontSize: '0.9rem'}}>{addr.city}, {addr.state} - {addr.pincode}</div>
                                                </div>
                                                <div style={{display: 'flex', gap: '0.5rem', flexShrink: 0}}>
                                                    <button type="button" onClick={(e) => handleEditAddress(idx, e)} style={{background: 'white', border: '1px solid #d1d5db', borderRadius: '4px', padding: '0.4rem', color: '#4b5563', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                                                        <Icon name="edit-2" size="16" />
                                                    </button>
                                                    <button type="button" onClick={(e) => handleDeleteAddress(idx, e)} style={{background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '4px', padding: '0.4rem', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                                                        <Icon name="trash-2" size="16" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <>
                                <div className="checkout-section">
                                    <div className="checkout-title" style={{display: 'flex', justifyContent: 'space-between'}}>
                                        <span><Icon name="user" size="20" style={{color: 'var(--accent-color)'}} /> 1. Contact Information</span>
                                        {savedAddresses.length > 0 && (
                                            <button type="button" onClick={() => setIsAddingNewAddress(false)} style={{background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: '0.9rem', cursor: 'pointer'}}>Cancel</button>
                                        )}
                                    </div>
                                    <div className="form-grid">
                                        <div className="form-group">
                                            <label className="form-label">Full Name</label>
                                            <input type="text" name="name" value={orderFormData.name} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress} />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Mobile Number</label>
                                            <input
                                                type="tel"
                                                name="phone"
                                                value={orderFormData.phone}
                                                onChange={handleOrderInputChange}
                                                onInput={(e) => e.target.value = e.target.value.replace(/[^0-9]/g, '')}
                                                className="form-input"
                                                required={isAddingNewAddress}
                                                pattern="[6-9][0-9]{9}"
                                                maxLength="10"
                                                title="Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9"
                                            />
                                        </div>
                                        {!currentUser && (
                                            <div className="form-group full-width">
                                                <label className="form-label">Email Address (To track orders)</label>
                                                <input
                                                    type="email"
                                                    name="email"
                                                    value={orderFormData.email}
                                                    onChange={handleOrderInputChange}
                                                    className="form-input"
                                                    required={isAddingNewAddress}
                                                    pattern="[a-zA-Z0-9._%+\-]+@gmail\.com$"
                                                    title="Please enter a valid Google Mail address (e.g., name@gmail.com)"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="checkout-section">
                                    <div className="checkout-title"><Icon name="map-pin" size="20" style={{color: 'var(--accent-color)'}} /> 2. Shipping Address</div>
                                    <div className="form-grid">
                                        <div className="form-group full-width">
                                            <label className="form-label">House no./ Building name</label>
                                            <input type="text" name="address1" value={orderFormData.address1} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress} />
                                        </div>
                                        <div className="form-group full-width">
                                            <label className="form-label">Road name / Area / Colony</label>
                                            <input type="text" name="address2" value={orderFormData.address2} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress} />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Pincode</label>
                                            <input
                                                type="text"
                                                name="pincode"
                                                value={orderFormData.pincode}
                                                onChange={handleOrderInputChange}
                                                onInput={(e) => e.target.value = e.target.value.replace(/[^0-9]/g, '')}
                                                className="form-input"
                                                required={isAddingNewAddress}
                                                pattern="[1-9][0-9]{5}"
                                                maxLength="6"
                                                title="Please enter a valid 6-digit PIN code"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">City</label>
                                            <input type="text" name="city" value={orderFormData.city} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress} />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">State</label>
                                            <select name="state" value={orderFormData.state} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress}>
                                                <option value="">Select State</option>
                                                <option value="Andaman and Nicobar Islands">Andaman and Nicobar Islands</option>
                                                <option value="Andhra Pradesh">Andhra Pradesh</option>
                                                <option value="Arunachal Pradesh">Arunachal Pradesh</option>
                                                <option value="Assam">Assam</option>
                                                <option value="Bihar">Bihar</option>
                                                <option value="Chandigarh">Chandigarh</option>
                                                <option value="Chhattisgarh">Chhattisgarh</option>
                                                <option value="Dadra and Nagar Haveli and Daman and Diu">Dadra and Nagar Haveli</option>
                                                <option value="Delhi">Delhi</option>
                                                <option value="Goa">Goa</option>
                                                <option value="Gujarat">Gujarat</option>
                                                <option value="Haryana">Haryana</option>
                                                <option value="Himachal Pradesh">Himachal Pradesh</option>
                                                <option value="Jammu and Kashmir">Jammu and Kashmir</option>
                                                <option value="Jharkhand">Jharkhand</option>
                                                <option value="Karnataka">Karnataka</option>
                                                <option value="Kerala">Kerala</option>
                                                <option value="Ladakh">Ladakh</option>
                                                <option value="Lakshadweep">Lakshadweep</option>
                                                <option value="Madhya Pradesh">Madhya Pradesh</option>
                                                <option value="Maharashtra">Maharashtra</option>
                                                <option value="Manipur">Manipur</option>
                                                <option value="Meghalaya">Meghalaya</option>
                                                <option value="Mizoram">Mizoram</option>
                                                <option value="Nagaland">Nagaland</option>
                                                <option value="Odisha">Odisha</option>
                                                <option value="Puducherry">Puducherry</option>
                                                <option value="Punjab">Punjab</option>
                                                <option value="Rajasthan">Rajasthan</option>
                                                <option value="Sikkim">Sikkim</option>
                                                <option value="Tamil Nadu">Tamil Nadu</option>
                                                <option value="Telangana">Telangana</option>
                                                <option value="Tripura">Tripura</option>
                                                <option value="Uttar Pradesh">Uttar Pradesh</option>
                                                <option value="Uttarakhand">Uttarakhand</option>
                                                <option value="West Bengal">West Bengal</option>
                                            </select>
                                        </div>
                                        <div className="form-group full-width">
                                            <label className="form-label">Nearby Famous Place/Shop/School,etc.</label>
                                            <input type="text" name="landmark" value={orderFormData.landmark} onChange={handleOrderInputChange} className="form-input" required={isAddingNewAddress} />
                                        </div>
                                    </div>
                                </div>
                            </>
                        )}
                    </form>
                </div>
                <div>
                    <div className="checkout-summary">
                        <h3 style={{marginBottom: '1.5rem', fontSize: '1.2rem'}}>Order Summary</h3>

                        {itemsToCheckout.map(item => (
                            <div className="summary-product" key={item.id} style={{marginBottom: '1rem', paddingBottom: '1rem'}}>
                                <img src={item.image} className="summary-img" alt="Product" />
                                <div>
                                    <div style={{fontSize: '0.85rem', fontWeight: '500', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>{item.title}</div>
                                    <div style={{fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem'}}>Qty: {item.qty}</div>
                                </div>
                            </div>
                        ))}

                        <div className="summary-item total">
                            <span>Order Total:</span>
                            <span>₹{orderTotal}</span>
                        </div>

                        <div style={{display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '0.75rem', borderRadius: 'var(--radius-sm)'}}>
                            <Icon name="shield-check" size="24" />
                            <div>
                                <div style={{fontWeight: '600', fontSize: '0.9rem'}}>Cash on Delivery Available</div>
                                <div style={{fontSize: '0.75rem', marginTop: '0.1rem', opacity: 0.9}}>Pay securely when you receive your order</div>
                            </div>
                        </div>

                        <button className="btn btn-place-order" onClick={(e) => document.querySelector('form').requestSubmit()} disabled={isSubmitting}>
                            {isSubmitting ? "Processing..." : "PLACE ORDER"}
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    const renderSuccess = () => (
        <div className="animate-fade-in success-container">
            <div className="success-icon-container">
                <Icon name="check" size="40" />
            </div>
            <h1 className="success-title">Order Placed Successfully!</h1>
            <p className="success-message">
                Thank you for your purchase. Your order details have been received.
            </p>
            <div className="order-id">
                Order ID: <span style={{color: 'var(--accent-color)'}}>{orderId}</span>
            </div>
            <div>
                <button className="btn-continue" onClick={() => { setCurrentView('store'); window.scrollTo(0,0); }}>
                    Continue Shopping
                </button>
            </div>
        </div>
    );

    return (
        <div>
            {renderHeader()}

            <main>
                {currentView === 'store' && renderStore()}
                {currentView === 'login' && renderLogin()}
                {currentView === 'admin' && renderAdminDashboard()}
                {currentView === 'product' && renderProductDetail()}
                {currentView === 'add_review' && renderAddReview()}
                {currentView === 'cart' && renderCart()}
                {currentView === 'checkout' && renderCheckout()}
                {currentView === 'success' && renderSuccess()}
                {currentView === 'myorders' && (
                    <MyOrdersView
                        currentUser={currentUser}
                        setCurrentView={setCurrentView}
                        handleCancelOrder={handleCancelOrder}
                        handleReturnOrder={handleReturnOrder}
                        setSelectedReceiptOrder={setSelectedReceiptOrder}
                        products={products}
                        setSelectedProduct={setSelectedProduct}
                        setCanUserReview={setCanUserReview}
                        setReviewReturnView={setReviewReturnView}
                        checkIsProductPurchased={checkIsProductPurchased}
                    />
                )}
            </main>

            {/* Mobile Bottom Navigation - Hide on product detail to prevent overlap with sticky action buttons */}
            {currentView !== 'product' && (
                <div className="mobile-bottom-nav">
                    <button className={`mobile-nav-item ${currentView === 'store' ? 'active' : ''}`} onClick={() => setCurrentView('store')}>
                    <Icon name="home" size="24" />
                    Home
                </button>
                <button className="mobile-nav-item" onClick={() => { setCurrentView('store'); window.scrollTo(0, 400); }}>
                    <Icon name="grid" size="24" />
                    Categories
                </button>
                <button className={`mobile-nav-item ${currentView === 'cart' ? 'active' : ''}`} onClick={() => setCurrentView('cart')} style={{position: 'relative'}}>
                    <Icon name="shopping-cart" size="24" />
                    Cart
                    {cart.length > 0 && <span className="cart-badge">{cart.length}</span>}
                </button>
                {currentUser && currentUser.isAdmin ? (
                    <button className={`mobile-nav-item ${currentView === 'admin' ? 'active' : ''}`} onClick={() => setCurrentView('admin')}>
                        <Icon name="settings" size="24" />
                        Admin
                    </button>
                ) : currentUser ? (
                    <button className={`mobile-nav-item ${currentView === 'myorders' ? 'active' : ''}`} onClick={() => setCurrentView('myorders')}>
                        <Icon name="package" size="24" />
                        My Orders
                    </button>
                ) : (
                    <button className={`mobile-nav-item ${currentView === 'login' ? 'active' : ''}`} onClick={() => setCurrentView('login')}>
                        <Icon name="user" size="24" />
                        Login
                    </button>
                )}
                </div>
            )}

            <footer>
                <div className="footer-bottom">
                    &copy; 2026 xzestore. All Rights Reserved.
                </div>
            </footer>

            <div className={`toast ${toastMsg ? 'show' : ''}`}>
                <Icon name="info" size="20" style={{ color: 'var(--accent-color)' }} />
                <span style={{marginLeft: '0.5rem'}}>{toastMsg}</span>
            </div>

            {selectedReceiptOrder && (
                <ReceiptModal
                    order={selectedReceiptOrder}
                    onClose={() => setSelectedReceiptOrder(null)}
                />
            )}
        </div>
    );
};

const MyOrdersView = ({
    currentUser,
    setCurrentView,
    handleCancelOrder,
    handleReturnOrder,
    setSelectedReceiptOrder,
    products,
    setSelectedProduct,
    setCanUserReview,
    setReviewReturnView,
    checkIsProductPurchased
}) => {
    const [orders, setOrders] = React.useState(null);
    const [selectedOrderDetails, setSelectedOrderDetails] = React.useState(null);

    React.useEffect(() => {
        let userEmail = currentUser && currentUser.email ? currentUser.email : null;
        if (!userEmail) {
            try {
                const saved = localStorage.getItem("expoz_user");
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (parsed && parsed.email) userEmail = parsed.email;
                }
            } catch(e) {}
        }

        const fetchOrders = async () => {
            let localOrders = [];
            try {
                if (userEmail) {
                    localOrders = JSON.parse(localStorage.getItem(`expoz_orders_${userEmail}`) || '[]');
                }
                if (localOrders.length === 0) {
                    // Check all stored orders in localStorage
                    for (let i = 0; i < localStorage.length; i++) {
                        const k = localStorage.key(i);
                        if (k && k.startsWith('expoz_orders_')) {
                            const found = JSON.parse(localStorage.getItem(k) || '[]');
                            if (Array.isArray(found)) localOrders.push(...found);
                        }
                    }
                }
                if (Array.isArray(localOrders) && localOrders.length > 0) {
                    const uniqueOrders = Array.from(new Map(localOrders.map(o => [o.orderId || o.id, o])).values());
                    setOrders(uniqueOrders);
                }
            } catch(e){}

            if (!userEmail) {
                if (localOrders.length === 0) setOrders([]);
                return;
            }

            try {
                const snapshot = await firebase.firestore().collection('orders')
                    .where('email', '==', userEmail)
                    .get();

                const fetchedOrders = [];
                snapshot.forEach(doc => {
                    fetchedOrders.push({ id: doc.id, ...doc.data() });
                });

                fetchedOrders.sort((a, b) => {
                    const tA = a.timestamp?.toMillis ? a.timestamp.toMillis() : (a.timestamp ? new Date(a.timestamp).getTime() : 0);
                    const tB = b.timestamp?.toMillis ? b.timestamp.toMillis() : (b.timestamp ? new Date(b.timestamp).getTime() : 0);
                    return tB - tA;
                });

                setOrders(fetchedOrders);
                localStorage.setItem(`expoz_orders_${userEmail}`, JSON.stringify(fetchedOrders));
            } catch (err) {
                console.error("Error fetching orders:", err);
                if (localOrders.length > 0) {
                    setOrders(localOrders);
                } else {
                    setOrders([]);
                }
            }
        };
        fetchOrders();
    }, [currentUser]);

    const handleReviewItem = (prod) => {
        if (!prod) return;
        if (setSelectedProduct) setSelectedProduct(prod);
        if (setCanUserReview) setCanUserReview(true);
        if (setReviewReturnView) setReviewReturnView('myorders');
        setCurrentView('add_review');
        window.scrollTo(0, 0);
    };

    const parsedOrderItems = React.useMemo(() => {
        if (!selectedOrderDetails) return [];
        const productsStr = selectedOrderDetails.products || '';
        const pIds = (selectedOrderDetails.productIds || []).map(String);

        // Robust regex parsing for items like "Title (xQuantity)"
        const rawItems = [];
        const re = /(.+?)\s*\(x(\d+)\)(?:,\s*|$)/g;
        let match;
        while ((match = re.exec(productsStr)) !== null) {
            rawItems.push({ title: match[1].trim(), qty: parseInt(match[2], 10) || 1 });
        }
        if (rawItems.length === 0 && productsStr) {
            rawItems.push({ title: productsStr.trim(), qty: 1 });
        }

        return rawItems.map((item, idx) => {
            const title = item.title;
            const qty = item.qty;
            const pId = pIds[idx] || null;

            let matchedProduct = null;
            if (pId && products) {
                matchedProduct = products.find(p => String(p.id) === pId);
            }
            if (!matchedProduct && title && products) {
                const cleanTitle = title.toLowerCase().trim();
                matchedProduct = products.find(p => (p.title || p.name || '').toLowerCase().trim() === cleanTitle);
                if (!matchedProduct) {
                    matchedProduct = products.find(p => {
                        const t = (p.title || p.name || '').toLowerCase().trim();
                        return t && (t === cleanTitle || t.startsWith(cleanTitle) || cleanTitle.startsWith(t));
                    });
                }
            }

            const finalProd = matchedProduct || {
                id: pId || ('order_item_' + idx),
                title: title,
                name: title,
                image: 'logo.jpg',
                images: []
            };

            return {
                title,
                qty,
                product: finalProd
            };
        });
    }, [selectedOrderDetails, products]);

    if (selectedOrderDetails) {
        return (
            <div className="animate-fade-in store-layout" style={{ display: 'block' }}>
                <div className="breadcrumb" style={{marginBottom: '1.5rem'}}>
                    <span className="breadcrumb-link" onClick={() => setSelectedOrderDetails(null)}>My Orders</span>
                    <Icon name="chevron-right" size="14" />
                    <span style={{color: 'var(--text-primary)'}}>Order Details</span>
                </div>

                <div style={{background: 'var(--card-bg)', padding: '1.5rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)'}}>
                    <div style={{display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1rem'}}>
                        <div>
                            <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)'}}>Order ID</div>
                            <div style={{fontWeight: '600'}}>{selectedOrderDetails.orderId}</div>
                        </div>
                        <div style={{textAlign: 'right'}}>
                            <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)'}}>Total Amount</div>
                            <div style={{fontWeight: '700', color: 'var(--accent-color)'}}>₹{selectedOrderDetails.total}</div>
                        </div>
                    </div>

                    <div style={{marginBottom: '1rem'}}>
                        <div style={{fontWeight: '600', marginBottom: '0.75rem'}}>Ordered Items:</div>
                        <div style={{display: 'flex', flexDirection: 'column', gap: '0.75rem'}}>
                            {parsedOrderItems && parsedOrderItems.length > 0 ? (
                                parsedOrderItems.map((item, idx) => {
                                    const prodImg = (item.product && item.product.image) || (item.product && item.product.images && item.product.images[0]) || 'logo.jpg';
                                    const canReviewThis = typeof checkIsProductPurchased === 'function' ? checkIsProductPurchased(item.product.id, item.title) : true;

                                    return (
                                        <div key={idx} style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: '0.75rem',
                                            background: 'var(--bg-primary, #f9fafb)',
                                            border: '1px solid var(--border-color)',
                                            borderRadius: 'var(--radius-sm, 6px)',
                                            gap: '1rem',
                                            flexWrap: 'wrap'
                                        }}>
                                            <div style={{display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 200px'}}>
                                                <img
                                                    src={prodImg}
                                                    alt={item.title}
                                                    style={{width: '46px', height: '46px', objectFit: 'cover', borderRadius: '4px', flexShrink: 0}}
                                                    onError={(e) => { e.target.src = 'logo.jpg'; }}
                                                />
                                                <div>
                                                    <div style={{fontWeight: '600', fontSize: '0.95rem', color: 'var(--text-primary)'}}>{item.title}</div>
                                                    <div style={{fontSize: '0.8rem', color: 'var(--text-secondary)'}}>Quantity: {item.qty}</div>
                                                </div>
                                            </div>
                                            {canReviewThis && (
                                                <button
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.35rem',
                                                        background: 'var(--accent-color)',
                                                        color: '#fff',
                                                        border: 'none',
                                                        padding: '0.4rem 0.85rem',
                                                        borderRadius: 'var(--radius-sm, 4px)',
                                                        fontSize: '0.82rem',
                                                        fontWeight: '600',
                                                        cursor: 'pointer',
                                                        whiteSpace: 'nowrap'
                                                    }}
                                                    onClick={() => handleReviewItem(item.product)}
                                                >
                                                    <Icon name="star" size="14" fill="#fff" stroke="#fff" />
                                                    Write Review
                                                </button>
                                            )}
                                        </div>
                                    );
                                })
                            ) : (
                                <div style={{fontSize: '0.95rem', color: 'var(--text-secondary)'}}>{selectedOrderDetails.products}</div>
                            )}
                        </div>
                    </div>

                    <div style={{marginBottom: '1rem'}}>
                        <div style={{fontWeight: '600', marginBottom: '0.5rem'}}>Delivery Details:</div>
                        <div style={{fontSize: '0.95rem', color: 'var(--text-secondary)'}}>
                            <div style={{fontWeight: '600', marginBottom: '0.25rem', color: 'var(--text-primary)'}}>{selectedOrderDetails.name}</div>
                            {(() => {
                                const rawAddress = selectedOrderDetails.address || '';
                                let cleanAddress = rawAddress
                                    .replace(/House:\s*/gi, '')
                                    .replace(/Road\/Area:\s*/gi, '')
                                    .replace(/Landmark:\s*(N\/A)?/gi, '')
                                    .replace(/City:\s*/gi, '')
                                    .replace(/State:\s*/gi, '')
                                    .replace(/PIN:\s*/gi, '');

                                cleanAddress = cleanAddress.replace(/,\s*,/g, ',').replace(/^[,\s]+/, '').replace(/[,\s]+$/, '');
                                return <div style={{marginBottom: '0.25rem', lineHeight: '1.4'}}>{cleanAddress}</div>;
                            })()}
                            Phone: {selectedOrderDetails.phone}
                        </div>
                    </div>

                        <div className={`tracking-container ${selectedOrderDetails.status && (selectedOrderDetails.status.includes('Cancel') || selectedOrderDetails.status.includes('Return')) ? 'tracking-cancelled' : ''}`}>
                            <div className="tracking-title">Order Tracking</div>
                            <div className="tracking-timeline">
                                {(() => {
                                    const currentStatus = selectedOrderDetails.status || 'Pending';
                                    const isCancelled = currentStatus.includes('Cancel') || currentStatus.includes('Return');
                                    const statusMap = {
                                        'Pending': 0,
                                        'Processing': 0,
                                        'Order Confirmed': 1,
                                        'Shipped': 2,
                                        'Out For Delivery': 3,
                                        'Delivered': 4
                                    };
                                    let progressIndex = statusMap[currentStatus] !== undefined ? statusMap[currentStatus] : 0;
                                    if (isCancelled) progressIndex = 0;

                                    const formatStepDate = (d) => {
                                        if (!d) return null;
                                        try {
                                            let dateObj;
                                            if (d && typeof d.toDate === 'function') dateObj = d.toDate();
                                            else if (d && d.seconds) dateObj = new Date(d.seconds * 1000);
                                            else dateObj = new Date(d);
                                            if (isNaN(dateObj.getTime())) return null;
                                            return dateObj.toLocaleString();
                                        } catch (e) {
                                            return null;
                                        }
                                    };

                                    const steps = [
                                        { title: 'Order Placed', desc: 'Your order has been received.', date: selectedOrderDetails.date || selectedOrderDetails.timestamp },
                                        { title: 'Order Confirmed', desc: 'Your order has been confirmed by the seller.', date: selectedOrderDetails.confirmedAt || '' },
                                        { title: 'Shipped', desc: 'Seller has processed and shipped your order.', date: selectedOrderDetails.shippedAt || '' },
                                        { title: 'Out For Delivery', desc: 'Your item is out for delivery.', date: selectedOrderDetails.outForDeliveryAt || '' },
                                        { title: 'Delivered', desc: 'Your item has been delivered.', date: selectedOrderDetails.deliveredAt || '' }
                                    ];

                                    return (
                                        <>
                                            {!isCancelled && (
                                                <div className="tracking-timeline-progress" style={{
                                                    height: `${(progressIndex / (steps.length - 1)) * 100}%`
                                                }}></div>
                                            )}
                                            {isCancelled && (
                                                <div className="tracking-timeline-progress" style={{ height: '0%' }}></div>
                                            )}

                                            {steps.map((step, idx) => {
                                                const isActive = idx === progressIndex;
                                                const isCompleted = idx < progressIndex;
                                                let stepClasses = "tracking-step";
                                                if (isCompleted) stepClasses += " completed";
                                                if (isActive) stepClasses += " active";
                                                if (isCancelled && idx === 0) stepClasses += " cancelled active";

                                                return (
                                                    <div key={idx} className={stepClasses}>
                                                        <div className="tracking-step-dot"></div>
                                                        <div className="tracking-step-content">
                                                            <div className="tracking-step-title">
                                                                {isCancelled && idx === 0 ? currentStatus : step.title}
                                                            </div>
                                                            {(isCompleted || isActive || isCancelled) && (
                                                                <div className="tracking-step-desc">{isCancelled && idx === 0 ? 'Order was cancelled or returned.' : step.desc}</div>
                                                            )}
                                                            {(isCompleted || isActive) && formatStepDate(step.date) && (
                                                                <div className="tracking-step-date">{formatStepDate(step.date)}</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </>
                                    );
                                })()}
                            </div>
                        </div>

                        <div style={{display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginTop: '1rem'}}>
                        <div style={{display: 'flex', gap: '0.5rem'}}>
                            <button
                                style={{background: 'none', border: '1px solid var(--accent-color)', color: 'var(--accent-color)', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer'}}
                                onClick={() => setSelectedReceiptOrder(selectedOrderDetails)}
                            >
                                Receipt
                            </button>
                            {(!selectedOrderDetails.status || selectedOrderDetails.status === 'Pending' || selectedOrderDetails.status === 'Processing') && (
                                <button
                                    style={{background: 'none', border: '1px solid #ef4444', color: '#ef4444', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer'}}
                                    onClick={async () => {
                                        const success = await handleCancelOrder(selectedOrderDetails);
                                        if (success) {
                                            setSelectedOrderDetails({...selectedOrderDetails, status: 'Cancellation Requested'});
                                        }
                                    }}
                                >
                                    Request Cancellation
                                </button>
                            )}
                            {selectedOrderDetails.status === 'Delivered' &&
                             (() => {
                                 if (!selectedOrderDetails.deliveredAt) return true;
                                 let d = selectedOrderDetails.deliveredAt;
                                 if (d.toDate) d = d.toDate();
                                 else if (d.seconds) d = new Date(d.seconds * 1000);
                                 else d = new Date(d);
                                 if (isNaN(d.getTime())) return true;
                                 return (new Date().getTime() - d.getTime()) / (1000 * 3600 * 24) <= 7;
                             })() && (
                                <button
                                    style={{background: 'none', border: '1px solid #eab308', color: '#eab308', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', marginLeft: '0.5rem'}}
                                    onClick={async () => {
                                        const success = await handleReturnOrder(selectedOrderDetails);
                                        if (success) {
                                            setSelectedOrderDetails({...selectedOrderDetails, status: 'Return Requested'});
                                        }
                                    }}
                                >
                                    Request Return
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in store-layout" style={{ display: 'block' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                <Icon name="package" size="28" style={{color: 'var(--accent-color)'}} />
                <h2 style={{ fontSize: '1.5rem' }}>My Orders</h2>
            </div>

            {orders === null ? (
                <div style={{textAlign: 'center', padding: '4rem 0'}}>Loading orders...</div>
            ) : orders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '4rem 0', color: 'var(--text-secondary)', background: 'var(--card-bg)', borderRadius: 'var(--radius-md)' }}>
                    <p style={{fontSize: '1.1rem'}}>You have not placed any orders yet.</p>
                    <button className="btn-continue" style={{ marginTop: '1.5rem' }} onClick={() => setCurrentView('store')}>
                        Start Shopping
                    </button>
                </div>
            ) : (
                <div style={{display: 'flex', flexDirection: 'column', gap: '1rem'}}>
                    {orders.map(order => (
                        <div key={order.id} onClick={() => setSelectedOrderDetails(order)} style={{background: 'var(--card-bg)', padding: '1.5rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', cursor: 'pointer'}}>
                            <div style={{display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1rem'}}>
                                <div>
                                    <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)'}}>Order ID</div>
                                    <div style={{fontWeight: '600'}}>{order.orderId}</div>
                                </div>
                                <div style={{textAlign: 'right'}}>
                                    <div style={{fontSize: '0.9rem', color: 'var(--text-secondary)'}}>Total Amount</div>
                                    <div style={{fontWeight: '700', color: 'var(--accent-color)'}}>₹{order.total}</div>
                                </div>
                            </div>
                            <div style={{marginBottom: '1rem'}}>
                                <div style={{fontWeight: '600', marginBottom: '0.5rem'}}>Items:</div>
                                <div style={{fontSize: '0.95rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{order.products}</div>
                            </div>
                            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                                <div style={{
                                    display: 'inline-block',
                                    padding: '0.25rem 0.75rem',
                                    background: order.status === 'Cancelled' ? '#fecdd3' : (order.status === 'Delivered' ? '#dcfce7' : (order.status === 'Order Confirmed' ? '#dbeafe' : '#fef9c3')),
                                    color: order.status === 'Cancelled' ? '#9f1239' : (order.status === 'Delivered' ? '#166534' : (order.status === 'Order Confirmed' ? '#1e40af' : '#854d0e')),
                                    borderRadius: 'var(--radius-sm)',
                                    fontSize: '0.8rem',
                                    fontWeight: 'bold'
                                }}>
                                    {order.status || 'Pending'}
                                </div>
                                <div style={{color: 'var(--accent-color)', fontSize: '0.9rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.25rem'}}>
                                    View Details <Icon name="chevron-right" size="16" />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const ReceiptModal = ({ order, onClose }) => {
    const [isDownloading, setIsDownloading] = React.useState(false);

    const handleDownload = async () => {
        const element = document.getElementById('receipt-card');
        if (!element) return;
        setIsDownloading(true);
        try {
            const canvas = await html2canvas(element, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.download = `Receipt_${order.orderId}.png`;
            link.href = dataUrl;
            link.click();
        } catch (error) {
            console.error("Error generating receipt photo:", error);
            alert("Failed to download receipt.");
        }
        setIsDownloading(false);
    };

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 9999,
                display: 'flex', justifyContent: 'center', alignItems: 'center',
                padding: '1rem', boxSizing: 'border-box'
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    background: 'white', borderRadius: '10px', width: '100%', maxWidth: '400px',
                    maxHeight: '90vh', display: 'flex', flexDirection: 'column',
                    overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)'
                }}
            >
                <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '0.75rem 1rem', borderBottom: '1px solid #e5e7eb',
                    background: 'white', flexShrink: 0
                }}>
                    <span style={{fontSize: '0.95rem', fontWeight: 700, color: '#111827'}}>Order Receipt</span>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close receipt"
                        style={{
                            background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                            borderRadius: '50%', width: '34px', height: '34px', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '18px', fontWeight: 700, lineHeight: 1, flexShrink: 0
                        }}
                    >
                        ✕
                    </button>
                </div>

                <div style={{overflowY: 'auto', flex: 1, WebkitOverflowScrolling: 'touch'}}>
                <div id="receipt-card" style={{
                    padding: '1.5rem 2rem', background: 'white', borderBottom: '1px dashed #ccc'
                }}>
                    <div style={{textAlign: 'center', marginBottom: '1.5rem'}}>
                        <img src="logo.jpg" alt="xzestore logo" style={{height: '100px', mixBlendMode: 'multiply', objectFit: 'contain'}} />
                    </div>

                    <div style={{borderBottom: '2px solid black', paddingBottom: '0.5rem', marginBottom: '1rem'}}>
                        <div style={{fontSize: '0.8rem', color: '#666', fontWeight: 600}}>ORDER RECEIPT</div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>Date: {new Date(order.timestamp?.toDate ? order.timestamp.toDate() : Date.now()).toLocaleDateString()}</div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>Order ID: <b>{order.orderId}</b></div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>Status: <b>{order.status || 'Pending'}</b></div>
                    </div>

                    <div style={{marginBottom: '1rem'}}>
                        <div style={{fontSize: '0.8rem', fontWeight: 600, color: '#333'}}>BILLED TO:</div>
                        <div style={{fontSize: '0.9rem', fontWeight: 600, color: 'black'}}>{order.name}</div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>{order.address}</div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>{order.pincode}</div>
                        <div style={{fontSize: '0.8rem', color: '#666'}}>Mob: {order.mobile}</div>
                    </div>

                    <div style={{background: '#f9fafb', padding: '1rem', borderRadius: '4px', marginBottom: '1.5rem'}}>
                        <div style={{fontSize: '0.8rem', fontWeight: 600, color: '#333', marginBottom: '0.5rem'}}>ITEMS:</div>
                        <div style={{fontSize: '0.9rem', color: 'black', whiteSpace: 'pre-wrap'}}>{order.products}</div>
                    </div>

                    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid black', paddingTop: '1rem'}}>
                        <div style={{fontSize: '1rem', fontWeight: 700, color: 'black'}}>TOTAL</div>
                        <div style={{fontSize: '1.2rem', fontWeight: 800, color: 'black'}}>₹{order.total}</div>
                    </div>

                    <div style={{textAlign: 'center', marginTop: '2rem', fontSize: '0.75rem', color: '#666'}}>
                        Thank you for shopping with us!
                    </div>
                </div>
                </div>

                <div style={{padding: '0.85rem 1rem', background: 'white', borderTop: '1px solid #e5e7eb', flexShrink: 0, display: 'flex', gap: '0.5rem'}}>
                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                            padding: '0.75rem 1rem', borderRadius: '4px', fontWeight: 'bold',
                            cursor: 'pointer', flex: '0 0 auto'
                        }}
                    >
                        Close
                    </button>
                    <button
                        type="button"
                        onClick={handleDownload}
                        disabled={isDownloading}
                        style={{
                            background: 'var(--accent-color)', color: 'white', border: 'none',
                            padding: '0.75rem 1.5rem', borderRadius: '4px', fontWeight: 'bold',
                            cursor: 'pointer', flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem'
                        }}
                    >
                        <Icon name="download" size="18" />
                        {isDownloading ? 'Generating...' : 'Download Photo'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
